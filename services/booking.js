const Booking = require("../models/booking.js");
const BookedNight = require("../models/bookedNight.js");
const User = require("../models/user.js");
const ExpressError = require("../utils/ExpressError.js");
const { getClient } = require("../utils/razorpay.js");
const email = require("./email.js");
const { priceStay } = require("../utils/pricing.js");
const { today, addDays, daysBetween, nightsOf } = require("../utils/dates.js");

const HOLD_MINUTES = 15; // how long dates are kept while the guest pays
const MAX_NIGHTS = 30;
const MAX_DAYS_AHEAD = 365;
const FREE_CANCEL_DAYS = 2; // full refund up to this many days before check-in

// ---------- nights ----------

// Takes every night of the booking, or none. Returns false if another booking has one.
async function claimNights(booking, expiresAt) {
  const nights = nightsOf(booking.checkIn, booking.checkOut);
  const listing = booking.listing._id || booking.listing;

  // MongoDB's own cleanup runs about once a minute, so clear expired holds now
  await BookedNight.deleteMany({
    listing,
    night: { $in: nights },
    booking: { $ne: booking._id },
    expiresAt: { $lte: new Date() },
  });

  // nights this booking already holds
  await BookedNight.updateMany(
    { booking: booking._id },
    expiresAt ? { $set: { expiresAt } } : { $unset: { expiresAt: 1 } },
  );

  const mine = await BookedNight.distinct("night", { booking: booking._id });
  const missing = nights.filter((night) => !mine.includes(night));
  if (missing.length === 0) return true;

  try {
    await BookedNight.insertMany(
      missing.map((night) => ({
        listing,
        night,
        booking: booking._id,
        ...(expiresAt && { expiresAt }),
      })),
      { ordered: false },
    );
  } catch (err) {
    if (err.code !== 11000) throw err; // 11000 = night already taken
  }

  // Counting (instead of trusting the error) keeps this correct when the browser
  // and the webhook confirm the same booking at the same time.
  const count = await BookedNight.countDocuments({ booking: booking._id });
  return count === nights.length;
}

const releaseNights = (bookingId) =>
  BookedNight.deleteMany({ booking: bookingId });

module.exports.unavailableNights = async (listingId) => {
  const docs = await BookedNight.find({
    listing: listingId,
    night: { $gte: today() },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  }).sort("night");
  return docs.map((doc) => doc.night);
};

// ---------- booking ----------

module.exports.createHold = async (listing, guest, checkIn, checkOut) => {
  const nights = daysBetween(checkIn, checkOut);

  if (checkIn < today()) {
    throw new ExpressError(400, "Check-in can't be in the past");
  }
  if (nights < 1) {
    throw new ExpressError(400, "Check-out must be after check-in");
  }
  if (nights > MAX_NIGHTS) {
    throw new ExpressError(400, `You can book up to ${MAX_NIGHTS} nights at a time`);
  }
  if (daysBetween(today(), checkIn) > MAX_DAYS_AHEAD) {
    throw new ExpressError(400, "You can only book up to a year ahead");
  }
  if (listing.owner.equals(guest._id)) {
    throw new ExpressError(400, "You can't book your own place");
  }
  if (!(listing.price >= 1)) {
    throw new ExpressError(400, "This place has no price yet, so it can't be booked");
  }

  // a guest choosing new dates gives up their earlier unpaid hold on this place
  const oldHolds = await Booking.find({
    listing: listing._id,
    guest: guest._id,
    status: "pending",
  });
  for (const hold of oldHolds) await cancelUnpaid(hold._id);

  const booking = new Booking({
    listing: listing._id,
    guest: guest._id,
    host: listing.owner,
    title: listing.title,
    location: [listing.location, listing.country].filter(Boolean).join(", "),
    imageUrl: listing.image?.url,
    checkIn,
    checkOut,
    nights,
    ...priceStay(listing.price, nights),
    holdExpiresAt: new Date(Date.now() + HOLD_MINUTES * 60 * 1000),
  });
  await booking.save();

  if (!(await claimNights(booking, booking.holdExpiresAt))) {
    await releaseNights(booking._id);
    await Booking.deleteOne({ _id: booking._id });
    throw new ExpressError(409, "Sorry, some of those dates were just booked");
  }
  return booking;
};

async function cancelUnpaid(bookingId) {
  const booking = await Booking.findOneAndUpdate(
    { _id: bookingId, status: "pending" },
    { status: "cancelled", cancelledBy: "guest" },
    { returnDocument: "after" },
  );
  if (booking) await releaseNights(bookingId);
  return booking;
}

const lastFreeCancelDay = (booking) =>
  addDays(booking.checkIn, -FREE_CANCEL_DAYS);

const isRefundable = (booking) => today() <= lastFreeCancelDay(booking);

module.exports.lastFreeCancelDay = lastFreeCancelDay;
module.exports.isRefundable = isRefundable;
module.exports.canCancel = (booking) =>
  (booking.status === "pending" && booking.holdExpiresAt > new Date()) ||
  (booking.status === "confirmed" && today() < booking.checkIn);

// by: "guest" or "host". A host who cancels always triggers a full refund.
module.exports.cancel = async (booking, by) => {
  if (booking.status === "pending" && by === "guest") {
    const cancelled = await cancelUnpaid(booking._id);
    if (cancelled) return cancelled;
    throw new ExpressError(409, "This booking just changed. Please check it again.");
  }
  if (today() >= booking.checkIn) {
    throw new ExpressError(400, "This stay has already started, so it can't be cancelled");
  }
  const refundDue = by === "host" || isRefundable(booking);
  const cancelled = await Booking.findOneAndUpdate(
    { _id: booking._id, status: "confirmed" },
    { status: "cancelled", cancelledBy: by, refundDue },
    { returnDocument: "after" },
  );
  if (!cancelled) {
    throw new ExpressError(400, "This booking can't be cancelled");
  }
  await releaseNights(booking._id);
  email.bookingCancelled(cancelled);
  return refundDue ? refund(booking._id) : cancelled;
};

// ---------- payment ----------

module.exports.createOrder = async (booking) => {
  if (booking.status !== "pending" || booking.holdExpiresAt <= new Date()) {
    throw new ExpressError(409, "Your hold on these dates has ended. Please book again.");
  }
  if (booking.orderId) return booking.orderId; // the guest pressed Pay again

  const host = await User.findById(booking.host);
  const order = {
    amount: booking.total, // always from our database, never from the browser
    currency: "INR",
    receipt: booking._id.toString(),
    notes: { bookingId: booking._id.toString() },
  };
  if (host?.payoutAccountId) {
    // Razorpay Route: the host's share is held until the day after check-in
    order.transfers = [
      {
        account: host.payoutAccountId,
        amount: booking.subtotal,
        currency: "INR",
        on_hold: true,
        on_hold_until: Math.floor(
          new Date(`${addDays(booking.checkIn, 1)}T00:00:00Z`) / 1000,
        ),
      },
    ];
  }
  const { id } = await getClient().orders.create(order);

  // if two clicks raced, both use whichever order was saved first
  const saved = await Booking.findOneAndUpdate(
    { _id: booking._id, orderId: null },
    { orderId: id, payoutAccountId: host?.payoutAccountId },
    { returnDocument: "after" },
  );
  return saved ? id : (await Booking.findById(booking._id)).orderId;
};

// Called by the browser after paying, by the webhook, and when the guest reopens
// an unpaid booking. Safe to call many times for the same payment.
module.exports.settlePayment = async (booking, paymentId) => {
  const api = getClient();
  let payment = await api.payments.fetch(paymentId);

  if (
    payment.order_id !== booking.orderId ||
    Number(payment.amount) !== booking.total ||
    payment.currency !== "INR"
  ) {
    throw new ExpressError(400, "This payment doesn't match the booking");
  }
  if (payment.status === "authorized") {
    try {
      payment = await api.payments.capture(paymentId, booking.total, "INR");
    } catch (err) {
      payment = await api.payments.fetch(paymentId); // maybe captured a moment ago
    }
  }
  if (payment.status !== "captured" && payment.status !== "refunded") {
    throw new ExpressError(402, "The payment did not go through");
  }

  if (payment.status === "captured") {
    const current = await Booking.findById(booking._id);
    if (current.status === "pending") {
      const gotNights = await claimNights(current, null);
      const updated = await Booking.findOneAndUpdate(
        { _id: booking._id, status: "pending" },
        gotNights
          ? { status: "confirmed", paymentStatus: "paid", paymentId }
          : { status: "cancelled", cancelledBy: "system" },
        { returnDocument: "after" },
      );
      // only one caller gets "updated" back, so the emails go out once
      if (updated?.status === "confirmed") {
        email.bookingConfirmed(
          updated,
          isRefundable(updated) && lastFreeCancelDay(updated),
        );
        return updated;
      }
    }
  }

  let latest = await Booking.findById(booking._id);
  if (latest.status === "confirmed") return latest;

  // Paid, but the booking is gone: the hold ran out and someone else took the
  // dates, or the guest cancelled while paying. Give the money back.
  await releaseNights(booking._id);
  const paidLate = await Booking.findOneAndUpdate(
    { _id: booking._id, paymentStatus: "unpaid" },
    { paymentStatus: "paid", paymentId, refundDue: true },
    { returnDocument: "after" },
  );
  if (paidLate) email.paidTooLate(paidLate);
  latest = await Booking.findById(booking._id);
  return latest.refundDue ? refund(booking._id) : latest;
};

// Finds a payment we never heard about, for example when the guest's browser
// closed right after paying.
module.exports.findMissedPayment = async (booking) => {
  if (booking.paymentStatus !== "unpaid" || !booking.orderId) return booking;
  const { items } = await getClient().orders.fetchPayments(booking.orderId);
  const paid = items.find((p) => ["authorized", "captured"].includes(p.status));
  return paid ? module.exports.settlePayment(booking, paid.id) : booking;
};

// Both are called by refund() and by the webhook. Only the first one to mark the
// refund as done sends the email, and a finished refund never goes back to failed.
async function refundDone(paymentId, refundId) {
  const booking = await Booking.findOneAndUpdate(
    { paymentId, paymentStatus: { $in: ["refund_pending", "refund_failed"] } },
    { paymentStatus: "refunded", ...(refundId && { refundId }) },
    { returnDocument: "after" },
  );
  if (booking) email.refundSent(booking);
}

const refundFailed = (paymentId) =>
  Booking.updateOne(
    { paymentId, paymentStatus: "refund_pending" },
    { paymentStatus: "refund_failed" },
  );

async function refund(bookingId) {
  // only one caller gets past this line, so a refund can't be sent twice
  const booking = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      refundDue: true,
      paymentStatus: { $in: ["paid", "refund_failed"] },
    },
    { paymentStatus: "refund_pending" },
    { returnDocument: "after" },
  );
  if (!booking) return Booking.findById(bookingId);

  const api = getClient();
  try {
    const result = await api.payments.refund(booking.paymentId, {
      amount: booking.total,
      // also take back the host's share if it was sent by Route
      ...(booking.payoutAccountId && { reverse_all: true }),
    });
    if (result.status === "processed") {
      await refundDone(booking.paymentId, result.id);
    } else {
      // Razorpay tells the webhook when it's finished
      await Booking.updateOne({ _id: bookingId }, { refundId: result.id });
    }
  } catch (err) {
    // the refund may have worked even though the reply got lost
    const payment = await api.payments
      .fetch(booking.paymentId)
      .catch(() => null);
    if (payment?.status === "refunded") {
      await refundDone(booking.paymentId);
    } else {
      await refundFailed(booking.paymentId);
      console.error(`REFUND FAILED for booking ${bookingId}:`, err.error || err.message);
    }
  }
  return Booking.findById(bookingId);
}
module.exports.refund = refund;
module.exports.refundDone = refundDone;
module.exports.refundFailed = refundFailed;

// ---------- listing ----------

module.exports.hasUpcoming = async (listingId) =>
  Boolean(
    await Booking.exists({
      listing: listingId,
      $or: [
        { status: "confirmed", checkOut: { $gt: today() } },
        { status: "pending", holdExpiresAt: { $gt: new Date() } },
      ],
    }),
  );

module.exports.FREE_CANCEL_DAYS = FREE_CANCEL_DAYS;
module.exports.HOLD_MINUTES = HOLD_MINUTES;
module.exports.MAX_NIGHTS = MAX_NIGHTS;
module.exports.MAX_DAYS_AHEAD = MAX_DAYS_AHEAD;
