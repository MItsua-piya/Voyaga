// All money is kept in paise (whole numbers), the unit Razorpay uses.

const GST_PERCENT = 18; // same rate the listings page shows

const priceStay = (pricePerNight, nights) => {
  const nightly = Math.round(pricePerNight * 100);
  const subtotal = nightly * nights;
  const gst = Math.round((subtotal * GST_PERCENT) / 100);
  return { nightly, subtotal, gst, total: subtotal + gst };
};

const formatMoney = (paise) =>
  "₹" +
  (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: paise % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });

module.exports = { GST_PERCENT, priceStay, formatMoney };
