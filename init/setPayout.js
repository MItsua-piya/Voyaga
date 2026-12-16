// Connects a host to their Razorpay Route linked account, so their share of each
// new payment goes straight to them.
// Usage: node init/setPayout.js <username> <acc_...>
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const mongoose = require("mongoose");
const User = require("../models/user.js");

const [username, accountId] = process.argv.slice(2);

async function main() {
  if (!username || !/^acc_\w+$/.test(accountId || "")) {
    throw new Error("Usage: node init/setPayout.js <username> <acc_...>");
  }
  await mongoose.connect(process.env.ATLASDB_URL);
  const result = await User.updateOne(
    { username, role: "host" },
    { payoutAccountId: accountId },
  );
  if (!result.matchedCount) throw new Error(`No host called "${username}"`);
  console.log(`${username} will now be paid through ${accountId}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
