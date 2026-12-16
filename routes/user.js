const express = require("express");

const router = express.Router();

const passport = require("passport");

const wrapAsync = require("../utils/wrapAsycn.js");

const { saveRedirectUrl } = require("../middleware.js");

const usersController = require("../controllers/users.js");
const passwordController = require("../controllers/password.js");

// Guests use /signup and /login, hosts use /host/signup and /host/login.
// The role comes from the address, never from the form, so it can't be faked.
for (const role of ["guest", "host"]) {
  const base = role === "host" ? "/host" : "";

  router
    .route(`${base}/signup`)
    .get(usersController.renderSignupForm(role))
    .post(saveRedirectUrl, wrapAsync(usersController.signup(role)));

  router
    .route(`${base}/login`)
    .get(usersController.renderLoginForm(role))
    .post(
      saveRedirectUrl,
      passport.authenticate("local", {
        failureRedirect: `${base}/login`,
        failureFlash: true,
      }),
      usersController.login(role),
    );
}

router
  .route("/forgot")
  .get(passwordController.renderForgot)
  .post(passwordController.sendReset);

router
  .route("/reset/:token")
  .get(wrapAsync(passwordController.renderReset))
  .post(wrapAsync(passwordController.reset));

router.get("/logout", usersController.logout);

module.exports = router;
