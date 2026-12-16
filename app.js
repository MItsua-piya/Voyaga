if (process.env.NODE_ENV != "production") {
  require("dotenv").config();
}
const express = require("express");

const app = express();
const mongoose = require("mongoose");
const Listing = require("./models/listing.js");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");

const dbUrl = process.env.ATLASDB_URL;
const path = require("path");
const ExpressError = require("./utils/ExpressError.js");

const session = require("express-session");
const MongoStore = require("connect-mongo").default;
const flash = require("connect-flash");
//passport requirements
const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");
const listingRouter = require("./routes/listing.js");
const userRouter = require("./routes/user.js");
const reviewsRouter = require("./routes/review.js");
const bookingRouter = require("./routes/booking.js");
const hostRouter = require("./routes/host.js");
const bookingController = require("./controllers/booking.js");
const wrapAsync = require("./utils/wrapAsycn.js");
const { formatDate } = require("./utils/dates.js");
const { formatMoney } = require("./utils/pricing.js");
const categories = require("./utils/categories.js");
const { HOLD_MINUTES, FREE_CANCEL_DAYS } = require("./services/booking.js");
main()
  .then(() => {
    console.log("Connected to DB");
  })
  .catch((err) => {
    console.log(err);
  });

async function main() {
  await mongoose.connect(dbUrl);

  // people who already had listings before host accounts existed stay hosts
  await User.updateMany(
    { _id: { $in: await Listing.distinct("owner") }, role: { $ne: "host" } },
    { role: "host" },
  );
}
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Razorpay webhook: needs the untouched request body, so it comes before the parsers
app.post(
  "/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  wrapAsync(bookingController.webhook),
);

app.use(express.urlencoded({ extended: true }));
app.use(methodOverride("_method"));
app.engine("ejs", ejsMate);
app.use(express.static(path.join(__dirname, "/public")));

const store = MongoStore.create({
  mongoUrl: dbUrl,
  crypto: {
    secret: process.env.SECRET,
  },
  touchAfter: 24 * 3600,
});
store.on("error", () => {
  console.log("ERROR in MONGO SESSION STORE");
});
app.set("trust proxy", 1); // Render handles HTTPS in front of the app

const sessionOptions = {
  store,
  secret: process.env.SECRET,
  resave: false,
  saveUninitialized: true,
  cookie: {
    maxAge: 7 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: "lax", // other websites can't submit forms as the logged-in user
    secure: "auto", // HTTPS-only cookie when the site runs on HTTPS
  },
};

app.use(session(sessionOptions));
app.use(flash());

app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));

// The login time is kept in the session, so a password reset can log out
// everyone who logged in before it.
passport.serializeUser((user, done) =>
  done(null, { username: user.username, at: Date.now() }),
);
passport.deserializeUser(async (saved, done) => {
  try {
    const { username, at } =
      typeof saved === "string" ? { username: saved, at: 0 } : saved;
    const user = await User.findByUsername(username);
    const loggedOut = !user || (user.passwordChangedAt && user.passwordChangedAt > at);
    done(null, loggedOut ? false : user);
  } catch (err) {
    done(err);
  }
});

app.use((req, res, next) => {
  res.locals.currUser = req.user;
  res.locals.success = req.flash("success");
  res.locals.error = req.flash("error");
  res.locals.currentPath = req.path;
  res.locals.formatDate = formatDate;
  res.locals.formatMoney = formatMoney;
  res.locals.categories = categories;
  next();
});

app.use("/", userRouter);
app.use("/", listingRouter);
app.use("/", bookingRouter);
app.use("/host", hostRouter);

app.get("/privacy", (req, res) => res.render("pages/privacy"));
app.get("/terms", (req, res) =>
  res.render("pages/terms", {
    holdMinutes: HOLD_MINUTES,
    freeCancelDays: FREE_CANCEL_DAYS,
  }),
);

app.use("/listings/:id/reviews", reviewsRouter);
app.all("/{*splat}", (req, res, next) => {
  next(new ExpressError(404, "Page Not Found !"));
});
app.use((err, req, res, next) => {
  let { statusCode = 500, message = "something went wrong" } = err;
  res.status(statusCode).render("error", { message });
  // res.status(statusCode)s.send(message);
});

app.listen(8080, () => {
  console.log("Server is listening on port 8080");
});
