const Joi = require("joi");
const categories = require("./utils/categories.js");
const { isDate } = require("./utils/dates.js");

module.exports.listingSchema = Joi.object({
  listing: Joi.object({
    title: Joi.string().required(),

    description: Joi.string().required(),

    location: Joi.string().required(),

    country: Joi.string().required(),

    price: Joi.number().required().min(0),

    image: Joi.string().allow("", null),

    category: Joi.string()
      .valid(...categories)
      .required(),
  }).required(),
});

module.exports.reviewSchema = Joi.object({
  review: Joi.object({
    rating: Joi.number().required().min(1).max(5),

    comment: Joi.string().required(),
  }).required(),
});

const stayDate = Joi.string()
  .custom((value, helpers) => (isDate(value) ? value : helpers.error("any.invalid")))
  .required()
  .messages({ "*": "Please choose valid check-in and check-out dates" });

module.exports.bookingSchema = Joi.object({
  checkIn: stayDate,
  checkOut: stayDate,
});
