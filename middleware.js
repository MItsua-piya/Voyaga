const mongoose = require("mongoose");
const Listing = require("./models/listing");
const Review = require("./models/review");
const Booking = require("./models/booking.js");
const ExpressError = require("./utils/ExpressError.js");
const { bookingSchema, reviewSchema } = require("./schema.js");

// where to send someone after they log in. A form submission can't be repeated
// by a redirect, so go back to the listing it was sent from.
const rememberPage = (req) => {
  req.session.redirectUrl =
    req.method === "GET"
      ? req.originalUrl
      : req.params.id && req.originalUrl.startsWith("/listings/")
        ? `/listings/${req.params.id}`
        : "/listings";
};

module.exports.isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated()) {
    rememberPage(req);
    req.flash("error", "Please log in first");
    return res.redirect("/login");
  }

  next();
};

// only hosts can list homes
module.exports.isHost = (req, res, next) => {
  if (!req.isAuthenticated()) {
    rememberPage(req);
    req.flash("error", "Log in as a host to list your home");
    return res.redirect("/host/login");
  }
  if (req.user.role !== "host") {
    return res.redirect("/host/become");
  }

  next();
};

module.exports.saveRedirectUrl = (req, res, next) => {
  if (req.session.redirectUrl) {
    res.locals.redirectUrl = req.session.redirectUrl;
  }

  next();
};

module.exports.isOwner = async (req, res, next) => {
  let { id } = req.params;
  let listing = await Listing.findById(id);
  if (!listing.owner.equals(req.user._id)) {
    req.flash("error", "you are not owner of this listing");
    return res.redirect(`/listings/${id}`);
  }
  next();
};

module.exports.validateReview = (req, res, next) => {
  let { error } = reviewSchema.validate(req.body);

  if (error) {
    let errMsg = error.details.map((el) => el.message).join(",");
    throw new ExpressError(400, errMsg);
  } else {
    next();
  }
};
module.exports.isreviewAuthor = async (req, res, next) => {
  try {
    let { id, reviewId } = req.params;

    let review = await Review.findById(reviewId);

    if (!review) {
      req.flash("error", "Review not found");
      return res.redirect(`/listings/${id}`);
    }

    if (!review.author.equals(req.user._id)) {
      req.flash("error", "You are not the author of this review");
      return res.redirect(`/listings/${id}`);
    }

    next();
  } catch (err) {
    next(err);
  }
};

module.exports.validateBooking = (req, res, next) => {
  const { error } = bookingSchema.validate({
    checkIn: req.body?.checkIn,
    checkOut: req.body?.checkOut,
  });

  if (error) {
    req.flash("error", error.details[0].message);
    return res.redirect(`/listings/${req.params.id}`);
  }
  next();
};

// Loads the booking and checks who is asking. Anyone else gets a 404, so
// booking links don't reveal whether a booking exists.
module.exports.loadBooking = async (req, res, next) => {
  const booking = mongoose.isValidObjectId(req.params.id)
    ? await Booking.findById(req.params.id)
        .populate("guest", "username email")
        .populate("host", "username email")
    : null;
  const isGuest = booking?.guest?._id.equals(req.user._id);
  const isHost = booking?.host?._id.equals(req.user._id);

  if (!isGuest && !isHost) {
    throw new ExpressError(404, "Booking not found");
  }
  req.booking = booking;
  res.locals.viewer = isGuest ? "guest" : "host";
  next();
};

module.exports.onlyGuest = (req, res, next) => {
  if (res.locals.viewer !== "guest") {
    throw new ExpressError(403, "Only the guest can do this");
  }
  next();
};
