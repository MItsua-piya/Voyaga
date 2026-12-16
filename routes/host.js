const express = require("express");
const router = express.Router();

const wrapAsync = require("../utils/wrapAsycn.js");
const { isLoggedIn, isHost } = require("../middleware.js");
const hostController = require("../controllers/host.js");

router
  .route("/become")
  .get(isLoggedIn, hostController.renderBecome)
  .post(isLoggedIn, wrapAsync(hostController.become));

router.get("/dashboard", isHost, wrapAsync(hostController.dashboard));

module.exports = router;
