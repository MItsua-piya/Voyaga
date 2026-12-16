// Stay dates are plain "YYYY-MM-DD" strings, so a booking never shifts by a day
// because the server and the guest are in different time zones.
// Strings in this format also compare correctly with < and >.

const DAY = 24 * 60 * 60 * 1000;

const toDate = (str) => new Date(`${str}T00:00:00Z`);
const toStr = (date) => date.toISOString().slice(0, 10);

const isDate = (str) =>
  typeof str === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(str) &&
  !isNaN(toDate(str)) &&
  toStr(toDate(str)) === str;

// today's date in India
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );

const addDays = (str, days) => toStr(new Date(toDate(str).getTime() + days * DAY));

const daysBetween = (from, to) => Math.round((toDate(to) - toDate(from)) / DAY);

// every night of a stay: check-in included, check-out not included
const nightsOf = (checkIn, checkOut) =>
  Array.from({ length: daysBetween(checkIn, checkOut) }, (_, i) =>
    addDays(checkIn, i),
  );

const formatDate = (str) =>
  toDate(str).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

module.exports = { isDate, today, addDays, daysBetween, nightsOf, formatDate };
