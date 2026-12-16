const crypto = require("crypto");
const User = require("../models/user.js");
const email = require("../services/email.js");

const LINK_MINUTES = 60;
const WAIT_MINUTES = 2; // between two reset emails to the same account
const MIN_LENGTH = 8;

// only the hash is stored, so a leaked database can't be used to reset passwords
const hash = (token) => crypto.createHash("sha256").update(token).digest("hex");
const minutesFromNow = (minutes) => new Date(Date.now() + minutes * 60 * 1000);

module.exports.renderForgot = (req, res) => {
  res.render("users/forgot");
};

async function sendResetLinks(address) {
  // Two accounts can share one email address, so each gets its own link.
  // strength: 2 ignores upper and lower case.
  const users = await User.find({ email: address })
    .collation({ locale: "en", strength: 2 })
    .limit(5);

  for (const { _id } of users) {
    const token = crypto.randomBytes(32).toString("hex");
    const user = await User.findOneAndUpdate(
      {
        _id,
        resetExpires: { $not: { $gt: minutesFromNow(LINK_MINUTES - WAIT_MINUTES) } },
      },
      { resetTokenHash: hash(token), resetExpires: minutesFromNow(LINK_MINUTES) },
      { returnDocument: "after" },
    );
    if (user) email.passwordReset(user, token, LINK_MINUTES);
  }
}

module.exports.sendReset = (req, res) => {
  const address = String(req.body?.email || "").trim();

  if (!address) {
    req.flash("error", "Please enter your email address");
    return res.redirect("/forgot");
  }
  if (!email.canSend()) {
    req.flash("error", "Password reset isn't available right now. Please try again later.");
    return res.redirect("/forgot");
  }

  // The answer, and how long it takes, is the same whether or not the account
  // exists. Otherwise this page could be used to find out who has an account.
  sendResetLinks(address).catch((err) =>
    console.error("Password reset failed:", err.message),
  );
  req.flash(
    "success",
    "If an account uses that email, we've sent a link to reset the password. Check your spam folder too.",
  );
  res.redirect("/login");
};

const findByToken = (token) =>
  User.findOne({
    resetTokenHash: hash(token),
    resetExpires: { $gt: new Date() },
  });

const linkExpired = (req, res) => {
  req.flash("error", "That link has expired or was already used. Ask for a new one.");
  res.redirect("/forgot");
};

module.exports.renderReset = async (req, res) => {
  const user = await findByToken(req.params.token);
  if (!user) return linkExpired(req, res);

  // keep the secret link out of the Referer header and the browser cache
  res.set({ "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" });
  res.render("users/reset", {
    token: req.params.token,
    username: user.username,
    minLength: MIN_LENGTH,
  });
};

module.exports.reset = async (req, res) => {
  const { token } = req.params;
  const { password, confirm } = req.body ?? {};

  if (typeof password !== "string" || password.length < MIN_LENGTH) {
    req.flash("error", `Use at least ${MIN_LENGTH} characters`);
    return res.redirect(`/reset/${token}`);
  }
  if (password !== confirm) {
    req.flash("error", "The two passwords don't match");
    return res.redirect(`/reset/${token}`);
  }

  // using up the link first means it can't work twice, even at the same moment
  const user = await User.findOneAndUpdate(
    { resetTokenHash: hash(token), resetExpires: { $gt: new Date() } },
    { $unset: { resetTokenHash: 1, resetExpires: 1 } },
    { returnDocument: "after" },
  );
  if (!user) return linkExpired(req, res);

  await user.setPassword(password);
  user.passwordChangedAt = new Date(); // logs out every other device (see app.js)
  await user.save();

  email.passwordChanged(user);
  req.flash("success", "Your password is changed. Log in with the new one.");
  res.redirect(user.role === "host" ? "/host/login" : "/login");
};
