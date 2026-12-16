const crypto = require("crypto");
const Razorpay = require("razorpay");
const ExpressError = require("./ExpressError.js");

let client;

const isConfigured = () =>
  Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

const getClient = () => {
  if (!isConfigured()) {
    throw new ExpressError(503, "Online payments are not set up yet");
  }
  if (!client) {
    client = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return client;
};

// compares in constant time, so the correct signature can't be guessed byte by byte
const signatureMatches = (body, signature, secret) => {
  if (!secret || typeof signature !== "string") return false;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const isValidPayment = (orderId, paymentId, signature) =>
  signatureMatches(
    `${orderId}|${paymentId}`,
    signature,
    process.env.RAZORPAY_KEY_SECRET,
  );

const isValidWebhook = (rawBody, signature) =>
  signatureMatches(rawBody, signature, process.env.RAZORPAY_WEBHOOK_SECRET);

module.exports = { isConfigured, getClient, isValidPayment, isValidWebhook };
