const express = require("express");
const router = express.Router();

const wrapAsync = require("../utils/wrapAsycn.js");
const {
  isLoggedIn,
  validateBooking,
  loadBooking,
  onlyGuest,
} = require("../middleware.js");
const bookingController = require("../controllers/booking.js");

router.post(
  "/listings/:id/bookings",
  isLoggedIn,
  validateBooking,
  wrapAsync(bookingController.createBooking),
);

router.get("/bookings", isLoggedIn, wrapAsync(bookingController.myTrips));

router.get(
  "/bookings/:id",
  isLoggedIn,
  wrapAsync(loadBooking),
  wrapAsync(bookingController.showBooking),
);

router.post(
  "/bookings/:id/order",
  isLoggedIn,
  wrapAsync(loadBooking),
  onlyGuest,
  wrapAsync(bookingController.createOrder),
);

router.post(
  "/bookings/:id/verify",
  isLoggedIn,
  wrapAsync(loadBooking),
  onlyGuest,
  wrapAsync(bookingController.verifyPayment),
);

// guest or host
router.post(
  "/bookings/:id/cancel",
  isLoggedIn,
  wrapAsync(loadBooking),
  wrapAsync(bookingController.cancelBooking),
);

router.post(
  "/bookings/:id/refund",
  isLoggedIn,
  wrapAsync(loadBooking),
  wrapAsync(bookingController.retryRefund),
);

module.exports = router;
