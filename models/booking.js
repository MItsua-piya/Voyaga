const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const { today } = require("../utils/dates.js");

const bookingSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
    guest: { type: Schema.Types.ObjectId, ref: "User", required: true },
    host: { type: Schema.Types.ObjectId, ref: "User", required: true },

    // copied from the listing, so later edits never change an existing booking
    title: String,
    location: String,
    imageUrl: String,

    checkIn: { type: String, required: true }, // "YYYY-MM-DD"
    checkOut: { type: String, required: true },
    nights: { type: Number, required: true },

    // money, in paise
    nightly: { type: Number, required: true },
    subtotal: { type: Number, required: true }, // the host's share
    gst: { type: Number, required: true },
    total: { type: Number, required: true }, // what the guest pays

    status: {
      type: String,
      enum: ["pending", "confirmed", "cancelled"],
      default: "pending",
    },
    holdExpiresAt: { type: Date, required: true },
    cancelledBy: { type: String, enum: ["guest", "host", "system"] },

    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refund_pending", "refunded", "refund_failed"],
      default: "unpaid",
    },
    refundDue: { type: Boolean, default: false }, // the guest must get their money back
    orderId: { type: String, index: true, sparse: true },
    paymentId: String,
    refundId: String,
    payoutAccountId: String, // set when the host's share was sent by Razorpay Route
  },
  { timestamps: true },
);

bookingSchema.index({ guest: 1, checkIn: -1 });
bookingSchema.index({ host: 1, checkIn: -1 });
bookingSchema.index({ listing: 1, checkOut: 1 });

// one word for the pages to show
bookingSchema.virtual("label").get(function () {
  if (this.status === "pending") {
    return this.holdExpiresAt > new Date() ? "Awaiting payment" : "Expired";
  }
  if (this.status === "cancelled") return "Cancelled";
  return this.checkOut <= today() ? "Completed" : "Confirmed";
});

module.exports = mongoose.model("Booking", bookingSchema);
