const Booking = require("../models/booking.js");
const Listing = require("../models/listing.js");
const bookings = require("../services/booking.js");
const { isConfigured, isValidPayment, isValidWebhook } = require("../utils/razorpay.js");

module.exports.createBooking = async (req, res) => {
  const { id } = req.params;
  const { checkIn, checkOut } = req.body;

  const listing = await Listing.findById(id);
  if (!listing) {
    req.flash("error", "Listing you requested for does not exist");
    return res.redirect("/listings");
  }

  try {
    const booking = await bookings.createHold(listing, req.user, checkIn, checkOut);
    res.redirect(`/bookings/${booking._id}`);
  } catch (err) {
    if (!err.statusCode) throw err;
    req.flash("error", err.message);
    res.redirect(`/listings/${id}`);
  }
};

module.exports.myTrips = async (req, res) => {
  const trips = await Booking.find({
    guest: req.user._id,
    // leave out holds that ended without any payment
    $or: [
      { paymentStatus: { $ne: "unpaid" } },
      { status: "pending", holdExpiresAt: { $gt: new Date() } },
    ],
  }).sort({ checkIn: -1 });
  res.render("bookings/index", { trips });
};

module.exports.showBooking = async (req, res) => {
  let { booking } = req;

  if (booking.status === "pending" && booking.orderId) {
    try {
      await bookings.findMissedPayment(booking);
      const fresh = await Booking.findById(booking._id);
      booking.set({
        status: fresh.status,
        paymentStatus: fresh.paymentStatus,
        cancelledBy: fresh.cancelledBy,
        refundDue: fresh.refundDue,
      });
    } catch (err) {
      console.error("Payment check failed:", err.error || err.message);
    }
  }

  res.render("bookings/show", {
    booking,
    canCancel: bookings.canCancel(booking),
    refundable: bookings.isRefundable(booking),
    lastFreeCancelDay: bookings.lastFreeCancelDay(booking),
    paymentsReady: isConfigured(),
  });
};

// the Pay button asks for this, then opens Razorpay Checkout
module.exports.createOrder = async (req, res) => {
  try {
    const orderId = await bookings.createOrder(req.booking);
    res.json({
      key: process.env.RAZORPAY_KEY_ID,
      order_id: orderId,
      amount: req.booking.total,
      currency: "INR",
      // Checkout closes by itself when the hold on the dates ends
      timeout: Math.max(
        1,
        Math.floor((req.booking.holdExpiresAt - Date.now()) / 1000),
      ),
    });
  } catch (err) {
    if (!err.statusCode || err.error) {
      console.error("Order creation failed:", err.error || err.message);
      return res
        .status(502)
        .json({ message: "Couldn't start the payment. Please try again." });
    }
    res.status(err.statusCode).json({ message: err.message });
  }
};

module.exports.verifyPayment = async (req, res) => {
  const { booking } = req;
  const { razorpay_payment_id: paymentId, razorpay_signature: signature } =
    req.body ?? {};

  // The signature proves the message came from Razorpay. It is checked against
  // the order id we saved, not the one the browser sent.
  if (!booking.orderId || !isValidPayment(booking.orderId, paymentId, signature)) {
    req.flash("error", "We couldn't verify that payment");
    return res.redirect(`/bookings/${booking._id}`);
  }

  try {
    const result = await bookings.settlePayment(booking, paymentId);
    if (result.status === "confirmed") {
      req.flash("success", "Payment received. Your stay is booked!");
    } else {
      req.flash(
        "error",
        "These dates were no longer available when you paid, so your payment is being refunded.",
      );
    }
  } catch (err) {
    console.error("Payment check failed:", err.error || err.message);
    req.flash(
      "error",
      "We're still confirming your payment. Refresh this page in a minute, and don't pay again.",
    );
  }
  res.redirect(`/bookings/${booking._id}`);
};

module.exports.cancelBooking = async (req, res) => {
  const { booking } = req;
  try {
    const result = await bookings.cancel(booking, res.locals.viewer);
    req.flash(
      "success",
      result.refundDue
        ? "Booking cancelled. The full amount is being refunded."
        : "Booking cancelled.",
    );
  } catch (err) {
    if (!err.statusCode) throw err;
    req.flash("error", err.message);
  }
  res.redirect(`/bookings/${booking._id}`);
};

module.exports.retryRefund = async (req, res) => {
  const result = await bookings.refund(req.booking._id);
  if (result.paymentStatus === "refund_failed") {
    req.flash("error", "The refund still didn't go through. Please try again later.");
  } else {
    req.flash("success", "Refund started.");
  }
  res.redirect(`/bookings/${req.booking._id}`);
};

// Razorpay calls this directly, so it works even if the guest closes the page.
module.exports.webhook = async (req, res) => {
  // req.body is the raw request, because the signature covers the exact bytes
  if (!Buffer.isBuffer(req.body) || !isValidWebhook(req.body, req.get("x-razorpay-signature"))) {
    return res.status(400).json({ message: "Invalid signature" });
  }
  const { event, payload } = JSON.parse(req.body);

  if (event === "payment.authorized" || event === "payment.captured") {
    const payment = payload.payment.entity;
    const booking =
      payment.order_id && (await Booking.findOne({ orderId: payment.order_id }));
    if (booking) await bookings.settlePayment(booking, payment.id);
  }

  if (event === "refund.processed") {
    const refund = payload.refund.entity;
    await bookings.refundDone(refund.payment_id, refund.id);
  }
  if (event === "refund.failed") {
    await bookings.refundFailed(payload.refund.entity.payment_id);
  }

  // any error above becomes a 500, and Razorpay sends the event again later
  res.json({ ok: true });
};
