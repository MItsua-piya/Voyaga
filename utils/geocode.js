const mbxGeocoding = require("@mapbox/mapbox-sdk/services/geocoding");
const ExpressError = require("./ExpressError.js");

const geocodingClient = mbxGeocoding({ accessToken: process.env.MAP_TOKEN });

// Turns "Alibag", "India" into a point for the map
module.exports = async (location, country) => {
  let response;
  try {
    response = await geocodingClient
      .forwardGeocode({ query: `${location}, ${country}`, limit: 1 })
      .send();
  } catch (err) {
    console.error("Map lookup failed:", err.message);
    throw new ExpressError(
      503,
      "We couldn't look up that location right now. Please try again.",
    );
  }

  const place = response.body.features[0];
  if (!place) {
    throw new ExpressError(
      400,
      "We couldn't find that place on the map. Check the location and country.",
    );
  }
  return place.geometry;
};
