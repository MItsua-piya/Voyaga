const Booking = require("../models/booking.js");
const Listing = require("../models/listing.js");
const User = require("../models/user.js");
const { today } = require("../utils/dates.js");

module.exports.renderBecome = (req, res) => {
  if (req.user.role === "host") return res.redirect("/host/dashboard");
  res.render("host/become");
};

module.exports.become = async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { role: "host" });
  req.flash("success", "You're a host now. Add your first home!");
  res.redirect("/listings/new");
};

module.exports.dashboard = async (req, res) => {
  const [listings, bookings] = await Promise.all([
    Listing.find({ owner: req.user._id }),
    Booking.find({ host: req.user._id, paymentStatus: { $ne: "unpaid" } })
      .populate("guest", "username email")
      .sort({ checkIn: 1 }),
  ]);

  const isUpcoming = (b) => b.status === "confirmed" && b.checkOut > today();

  res.render("host/dashboard", {
    listings,
    upcoming: bookings.filter(isUpcoming),
    past: bookings.filter((b) => !isUpcoming(b)).reverse(),
    // money the host keeps: every paid booking that isn't being refunded
    earned: bookings
      .filter((b) => b.paymentStatus === "paid" && !b.refundDue)
      .reduce((sum, b) => sum + b.subtotal, 0),
  });
};
