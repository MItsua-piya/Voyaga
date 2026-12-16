// The address used in emails. It comes from our own settings, never from the
// request: otherwise an attacker could make a reset link point to their site.
// Render sets RENDER_EXTERNAL_URL by itself.
module.exports = (
  process.env.SITE_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  "http://localhost:8080"
).replace(/\/+$/, "");
