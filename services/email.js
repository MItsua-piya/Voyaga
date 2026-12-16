const path = require("path");
const ejs = require("ejs");
const User = require("../models/user.js");
const siteUrl = require("../utils/siteUrl.js");
const { formatDate } = require("../utils/dates.js");
const { formatMoney } = require("../utils/pricing.js");

const TEMPLATE = path.join(__dirname, "../views/emails/message.ejs");
const isLocal = new URL(siteUrl).hostname === "localhost";

const isConfigured = () =>
  Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM);

// on your own computer, emails are printed in the terminal if Brevo isn't set up
module.exports.canSend = () => isConfigured() || isLocal;

// message: { subject, heading, lines: [text], details: [[label, value]], button: { text, url } }
async function send(to, message) {
  const { subject, heading, lines, details = [], button } = message;
  const text = [
    heading,
    ...lines,
    ...details.map(([label, value]) => `${label}: ${value}`),
    ...(button ? [`${button.text}: ${button.url}`] : []),
  ].join("\n\n");

  if (!isConfigured()) {
    if (isLocal) console.log(`\n--- Email to ${to}: ${subject} ---\n${text}\n---\n`);
    else console.error(`Email not sent ("${subject}"): BREVO_API_KEY or MAIL_FROM is missing`);
    return;
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender: { name: "Voyago", email: process.env.MAIL_FROM },
      to: [{ email: to }],
      subject,
      htmlContent: await ejs.renderFile(TEMPLATE, { heading, lines, details, button }),
      textContent: text,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error(`Brevo answered ${response.status}: ${await response.text()}`);
  }
}

// Runs in the background. A mail problem must never break a booking or a refund.
const inBackground = (name, work) => {
  work().catch((err) => console.error(`Email failed (${name}):`, err.message));
};

const stayDetails = (booking) => [
  ["Home", `${booking.title}, ${booking.location}`],
  ["Check-in", formatDate(booking.checkIn)],
  ["Check-out", formatDate(booking.checkOut)],
];
const bookingButton = (booking) => ({
  text: "View booking",
  url: `${siteUrl}/bookings/${booking._id}`,
});

const bookingEmails = (name, booking, build) =>
  inBackground(`${name}, booking ${booking._id}`, async () => {
    const [guest, host] = await Promise.all([
      User.findById(booking.guest._id || booking.guest),
      User.findById(booking.host._id || booking.host),
    ]);
    const { toGuest, toHost } = build(guest, host);
    const common = { button: bookingButton(booking) };
    const results = await Promise.allSettled([
      toGuest && guest && send(guest.email, { ...common, ...toGuest }),
      toHost && host && send(host.email, { ...common, ...toHost }),
    ]);
    const failed = results.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
  });

module.exports.bookingConfirmed = (booking, lastFreeCancelDay) =>
  bookingEmails("confirmed", booking, (guest, host) => ({
    toGuest: {
      subject: `Booking confirmed: ${booking.title}`,
      heading: "Your stay is booked",
      lines: [
        `Hi ${guest?.username}, your payment went through and your stay is confirmed.`,
        lastFreeCancelDay
          ? `You can cancel by ${formatDate(lastFreeCancelDay)} for a full refund.`
          : "This booking is non-refundable.",
      ],
      details: [
        ...stayDetails(booking),
        ["Total paid", formatMoney(booking.total)],
        ["Host", `${host?.username} (${host?.email})`],
      ],
    },
    toHost: {
      subject: `New booking: ${booking.title}`,
      heading: "You have a new booking",
      lines: [`Hi ${host?.username}, ${guest?.username} has booked and paid for your home.`],
      details: [
        ...stayDetails(booking),
        ["Your earnings", formatMoney(booking.subtotal)],
        ["Guest", `${guest?.username} (${guest?.email})`],
      ],
    },
  }));

module.exports.bookingCancelled = (booking) =>
  bookingEmails("cancelled", booking, (guest, host) => {
    const byHost = booking.cancelledBy === "host";
    return {
      toGuest: {
        subject: `Booking cancelled: ${booking.title}`,
        heading: "Your booking was cancelled",
        lines: [
          byHost
            ? `Hi ${guest?.username}, we're sorry, your host had to cancel this stay.`
            : `Hi ${guest?.username}, your booking is cancelled, as you asked.`,
          booking.refundDue
            ? `You'll get a full refund of ${formatMoney(booking.total)}. We'll email you again once it has been sent.`
            : "It was cancelled too late for a refund.",
        ],
        details: stayDetails(booking),
      },
      toHost: {
        subject: `Booking cancelled: ${booking.title}`,
        heading: "A booking was cancelled",
        lines: [
          byHost
            ? `Hi ${host?.username}, you cancelled ${guest?.username}'s stay. They get a full refund.`
            : `Hi ${host?.username}, ${guest?.username} cancelled their stay. Those dates are open again.`,
          booking.refundDue
            ? "There are no earnings from this booking."
            : `It was too late for a refund, so you keep your earnings of ${formatMoney(booking.subtotal)}.`,
        ],
        details: stayDetails(booking),
      },
    };
  });

// paid after the booking had already ended
module.exports.paidTooLate = (booking) =>
  bookingEmails("paid too late", booking, (guest) => ({
    toGuest: {
      subject: `We couldn't complete your booking: ${booking.title}`,
      heading: "Your booking didn't go through",
      lines: [
        booking.cancelledBy === "system"
          ? `Hi ${guest?.username}, someone else had booked these dates by the time your payment arrived.`
          : `Hi ${guest?.username}, your payment arrived after you released these dates.`,
        `You'll get a full refund of ${formatMoney(booking.total)}. We'll email you again once it has been sent.`,
      ],
      details: stayDetails(booking),
    },
  }));

module.exports.refundSent = (booking) =>
  bookingEmails("refund", booking, (guest) => ({
    toGuest: {
      subject: `Refund sent: ${formatMoney(booking.total)}`,
      heading: "Your refund has been sent",
      lines: [
        `Hi ${guest?.username}, we've refunded ${formatMoney(booking.total)} to the account or card you paid with.`,
        "Your bank may take a few working days to show it.",
      ],
      details: [
        ...stayDetails(booking),
        ...(booking.refundId ? [["Refund reference", booking.refundId]] : []),
      ],
    },
  }));

module.exports.passwordReset = (user, token, minutes) =>
  inBackground("password reset", () =>
    send(user.email, {
      subject: "Reset your Voyago password",
      heading: "Reset your password",
      lines: [
        `Someone asked to reset the password for your Voyago account, ${user.username}.`,
        `The link below works once and expires in ${minutes} minutes. If this wasn't you, ignore this email and your password stays the same.`,
      ],
      button: { text: "Choose a new password", url: `${siteUrl}/reset/${token}` },
    }),
  );

module.exports.passwordChanged = (user) =>
  inBackground("password changed", () =>
    send(user.email, {
      subject: "Your Voyago password was changed",
      heading: "Your password was changed",
      lines: [
        `The password for your account, ${user.username}, was just changed, and other devices were logged out.`,
        "If this wasn't you, reset your password again right away.",
      ],
      button: { text: "Reset password", url: `${siteUrl}/forgot` },
    }),
  );
