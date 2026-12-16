const Listing = require("../models/listing");
const bookings = require("../services/booking.js");
const { GST_PERCENT } = require("../utils/pricing.js");
const { today, addDays } = require("../utils/dates.js");
const geocode = require("../utils/geocode.js");

module.exports.index = async (req, res) => {
  const { category } = req.query;

  let allListing;

  if (category) {
    allListing = await Listing.find({ category });
  } else {
    allListing = await Listing.find({});
  }

  res.render("listings/index", { allListing });
};

module.exports.renderNewForm = (req, res) => {
  res.render("listings/new", { values: {} });
};

module.exports.showListing = async (req, res) => {
  let { id } = req.params;

  const listing = await Listing.findById(id)
    .populate({
      path: "reviews",
      populate: {
        path: "author",
      },
    })
    .populate("owner");

  if (!listing) {
    req.flash("error", "Listing you requested for does not exist");
    return res.redirect("/listings");
  }
  res.render("listings/show", {
    listing,
    booking: {
      unavailable: await bookings.unavailableNights(id),
      price: listing.price,
      gstPercent: GST_PERCENT,
      maxNights: bookings.MAX_NIGHTS,
      today: today(),
      lastDay: addDays(today(), bookings.MAX_DAYS_AHEAD),
    },
  });
};

module.exports.createListing = async (req, res) => {
  const { image, ...details } = req.body.listing;
  const newListing = new Listing(details);
  newListing.owner = req.user._id;

  try {
    newListing.geometry = await geocode(details.location, details.country);
  } catch (err) {
    // show the form again with everything they typed
    res.locals.error = err.message;
    return res.status(err.statusCode).render("listings/new", { values: details });
  }

  // only set the image if one was uploaded
  if (req.file) {
    newListing.image = { url: req.file.path, filename: req.file.filename };
  }

  await newListing.save();
  req.flash("success", "New Listing Created!");
  res.redirect("/listings");
};

module.exports.searchListings = async (req, res) => {
  let { q } = req.query;

  if (!q || q.trim() === "") {
    req.flash("error", "Please enter a destination to search");
    return res.redirect("/listings");
  }

  // escape special regex characters so input like "(" doesn't crash the search
  const safeQ = q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(safeQ, "i");

  const allListing = await Listing.find({
    $or: [
      { location: regex },
      { country: regex },
      { title: regex },
      { category: regex },
    ],
  });

  if (allListing.length === 0) {
    req.flash("error", `No listings found for "${q}"`);
    return res.redirect("/listings");
  }

  res.render("listings/index.ejs", { allListing });
};

const showEditForm = (res, listing) => {
  const originalImageUrl = listing.image.url.replace("/upload", "/upload/w_250");
  res.render("listings/edit", { listing, originalImageUrl });
};

module.exports.RenderEditForm = async (req, res) => {
  const listing = await Listing.findById(req.params.id);

  if (!listing) {
    req.flash("error", "Listing you requested for does not exist");
    return res.redirect("/listings");
  }
  showEditForm(res, listing);
};

module.exports.updateListing = async (req, res) => {
  const { id } = req.params;
  const { image, ...details } = req.body.listing;

  const listing = await Listing.findById(id);
  listing.set(details);

  // move the pin when the address changes
  if (listing.isModified("location") || listing.isModified("country")) {
    try {
      listing.geometry = await geocode(listing.location, listing.country);
    } catch (err) {
      res.locals.error = err.message;
      res.status(err.statusCode);
      return showEditForm(res, listing);
    }
  }

  if (req.file) {
    listing.image = { url: req.file.path, filename: req.file.filename };
  }

  await listing.save();
  req.flash("success", "Listing Updated!");
  res.redirect(`/listings/${id}`);
};

module.exports.destroyListing = async (req, res) => {
  let { id } = req.params;

  // guests who already paid must not lose their stay
  if (await bookings.hasUpcoming(id)) {
    req.flash(
      "error",
      "This home has upcoming bookings. Cancel them from your host dashboard before deleting it.",
    );
    return res.redirect(`/listings/${id}`);
  }

  await Listing.findByIdAndDelete(id);

  req.flash("success", "Listing Deleted");
  res.redirect("/listings");
};
