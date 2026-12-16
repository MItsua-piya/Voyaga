const mongoose = require("mongoose");
const Schema = mongoose.Schema;

// One document per listing per night. The unique index is what makes a double
// booking impossible: the database refuses the second one, even when two guests
// press the button at the same moment.
const bookedNightSchema = new Schema({
  listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
  night: { type: String, required: true }, // "YYYY-MM-DD"
  booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true },
  // set while the guest is paying, removed once the booking is confirmed
  expiresAt: Date,
});

bookedNightSchema.index({ listing: 1, night: 1 }, { unique: true });
bookedNightSchema.index({ booking: 1 });
// MongoDB deletes unpaid holds by itself after they expire
bookedNightSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("BookedNight", bookedNightSchema);
