const User = require("../models/user.js");

module.exports.renderSignupForm = (role) => (req, res) => {
  res.render("users/signup.ejs", { role });
};

module.exports.signup = (role) => async (req, res, next) => {
  try {
    let { username, email, password } = req.body;

    const newUser = new User({ email, username, role });

    const registeredUser = await User.register(newUser, password);

    req.login(registeredUser, (err) => {
      if (err) {
        return next(err);
      }

      req.flash("success", "Welcome to Voyago");

      const home = role === "host" ? "/host/dashboard" : "/listings";
      res.redirect(res.locals.redirectUrl || home);
    });
  } catch (e) {
    req.flash("error", e.message);
    res.redirect(role === "host" ? "/host/signup" : "/signup");
  }
};

module.exports.renderLoginForm = (role) => (req, res) => {
  res.render("users/login.ejs", { role });
};

module.exports.login = (role) => (req, res) => {
  // a guest account on the host page: offer to turn on hosting
  if (role === "host" && req.user.role !== "host") {
    return res.redirect("/host/become");
  }

  req.flash("success", "Welcome back to Voyago!");

  const home = role === "host" ? "/host/dashboard" : "/listings";
  res.redirect(res.locals.redirectUrl || home);
};

module.exports.logout = (req, res, next) => {
  req.logout((err) => {
    if (err) {
      return next(err);
    }

    req.flash("success", "You are logged out!");
    res.redirect("/listings");
  });
};
