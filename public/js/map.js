mapboxgl.accessToken = mapToken;

const map = new mapboxgl.Map({
  container: "map",
  style: "mapbox://styles/mapbox/streets-v12",
  center: coordinates,
  zoom: 8,
});

// built as text, so a location name can never run as code on the page
const popup = document.createElement("div");
popup.append(
  Object.assign(document.createElement("h3"), { textContent: locationAt }),
  Object.assign(document.createElement("p"), {
    textContent: "Exact Location provided after booking",
  }),
);

const marker = new mapboxgl.Marker({ color: "red" })
  .setLngLat(coordinates)
  .setPopup(
    new mapboxgl.Popup({ offset: 25 }).setDOMContent(popup),
  )
  .addTo(map);
