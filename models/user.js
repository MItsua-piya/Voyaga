const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const passportLocalMongoose = require("passport-local-mongoose").default;

const userSchema = new Schema({
  email: {
    type: String,
    required: true,
  },
  // guests can book homes; hosts can book homes and also list their own
  role: {
    type: String,
    enum: ["guest", "host"],
    default: "guest",
  },
  // Razorpay Route linked account ("acc_..."). When set, the host's share of
  // each payment goes straight to this account.
  payoutAccountId: String,

  // forgot password
  resetTokenHash: { type: String, index: true, sparse: true },
  resetExpires: Date,
  passwordChangedAt: Date,
});

userSchema.plugin(passportLocalMongoose);
module.exports = mongoose.model("User", userSchema);
