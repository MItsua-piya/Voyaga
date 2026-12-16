// Opens Razorpay Checkout. Card and UPI details go straight to Razorpay and
// never touch this site.
(() => {
  const button = document.getElementById("pay-button");
  const error = document.getElementById("pay-error");
  const form = document.getElementById("verify-form");
  const label = button.textContent;

  const reset = (message = "") => {
    button.disabled = false;
    button.textContent = label;
    error.textContent = message;
    error.hidden = !message;
  };

  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "Opening payment…";
    error.hidden = true;

    try {
      const response = await fetch(button.dataset.orderUrl, { method: "POST" });
      const order = await response.json();
      if (!response.ok) return reset(order.message);

      const checkout = new Razorpay({
        ...order,
        name: "Voyago",
        description: button.dataset.description,
        prefill: { name: button.dataset.name, email: button.dataset.email },
        theme: { color: "#fe424d" },
        modal: { ondismiss: () => reset() },
        handler: (result) => {
          button.textContent = "Confirming…";
          form.elements.razorpay_payment_id.value = result.razorpay_payment_id;
          form.elements.razorpay_signature.value = result.razorpay_signature;
          form.submit();
        },
      });
      checkout.open();
    } catch (err) {
      reset("Couldn't open the payment window. Check your connection and try again.");
    }
  });

  // count down the time the dates are held for
  const timer = document.getElementById("hold-timer");
  const endsAt = Date.now() + Number(timer.dataset.seconds) * 1000;
  const tick = () => {
    const left = Math.round((endsAt - Date.now()) / 1000);
    if (left <= 0) return location.reload();
    timer.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    setTimeout(tick, 1000);
  };
  tick();
})();
