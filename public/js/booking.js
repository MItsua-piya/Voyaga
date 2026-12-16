// Date picker and live price on the listing page.
// The server checks the dates and works out the price again, so nothing here is trusted.
(() => {
  const { unavailable, price, gstPercent, maxNights, today, lastDay } = bookingInfo;
  const form = document.getElementById("booking-form");
  const checkInInput = document.getElementById("checkIn");
  const checkOutInput = document.getElementById("checkOut");
  const summary = document.getElementById("price-summary");
  const error = document.getElementById("booking-error");

  const DAY = 24 * 60 * 60 * 1000;
  const addDays = (str, n) =>
    new Date(new Date(`${str}T00:00:00Z`).getTime() + n * DAY)
      .toISOString()
      .slice(0, 10);
  const money = (paise) =>
    "₹" +
    (paise / 100).toLocaleString("en-IN", {
      minimumFractionDigits: paise % 100 ? 2 : 0,
      maximumFractionDigits: 2,
    });

  const showError = (message) => {
    error.textContent = message;
    error.hidden = !message;
  };

  // the latest possible check-out: the next booked night, or the longest allowed stay
  const lastCheckOut = (checkIn) => {
    const longest = addDays(checkIn, maxNights);
    const nextBooked = unavailable.find((night) => night > checkIn);
    return nextBooked && nextBooked < longest ? nextBooked : longest;
  };

  const updatePrice = () => {
    const checkIn = checkInInput.value;
    const checkOut = checkOutInput.value;
    summary.hidden = !(checkIn && checkOut && checkOut > checkIn);
    if (summary.hidden) return;

    showError("");
    const nights = Math.round((new Date(checkOut) - new Date(checkIn)) / DAY);
    const nightly = Math.round(price * 100);
    const subtotal = nightly * nights;
    const gst = Math.round((subtotal * gstPercent) / 100);

    document.getElementById("stay-label").textContent =
      `${money(nightly)} × ${nights} ${nights === 1 ? "night" : "nights"}`;
    document.getElementById("stay-price").textContent = money(subtotal);
    document.getElementById("gst-price").textContent = money(gst);
    document.getElementById("total-price").textContent = money(subtotal + gst);
  };

  // If the date picker couldn't load, the browser's own date fields still work.
  if (window.flatpickr) {
    const options = {
      dateFormat: "Y-m-d",
      altInput: true,
      altFormat: "D, j M Y",
      disableMobile: true,
    };
    const checkOutPicker = flatpickr(checkOutInput, {
      ...options,
      minDate: addDays(today, 1),
      onChange: updatePrice,
    });
    flatpickr(checkInInput, {
      ...options,
      minDate: today,
      maxDate: lastDay,
      disable: unavailable,
      onChange: (dates, checkIn) => {
        if (!checkIn) return;
        const first = addDays(checkIn, 1);
        const last = lastCheckOut(checkIn);
        const keep = checkOutInput.value >= first && checkOutInput.value <= last;
        checkOutPicker.set({ minDate: first, maxDate: last });
        if (!keep) checkOutPicker.setDate(first);
        updatePrice();
      },
    });
  } else {
    checkInInput.addEventListener("change", updatePrice);
    checkOutInput.addEventListener("change", updatePrice);
  }

  form.addEventListener("submit", (event) => {
    if (!checkInInput.value || !checkOutInput.value) {
      event.preventDefault();
      showError("Please choose your check-in and check-out dates");
    }
  });
})();
