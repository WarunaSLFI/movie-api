// Joi validation schemas: a description of what valid Movie request data
// looks like. A schema only describes the rules; middleware/validateMovie.js
// runs a schema against req.body before the Controller.
//
// POST and PUT (movieCreateSchema)
//   title     required string, trimmed, 1-255 characters
//   director  required string, trimmed, 1-255 characters
//   year      required integer, minimum 1888, maximum current year + 5
//   unknown fields are rejected
//
// PATCH (movieUpdateSchema)
//   the same field rules, but every field is optional,
//   at least one valid field is required, unknown fields are rejected
import Joi from "joi";

export const FIRST_FILM_YEAR = 1888; // Roundhay Garden Scene, the oldest surviving film
export const MAX_TEXT_LENGTH = 255; // VARCHAR(255) in database.sql
const YEARS_AHEAD = 5; // announced films can be up to five years ahead

// The maximum year is calculated for every request, so it moves forward on
// New Year's Day without restarting the server.
function notAfterMaximumYear(value, helpers) {
  const limit = new Date().getFullYear() + YEARS_AHEAD;
  return value > limit ? helpers.error("number.max", { limit }) : value;
}

// Field rules shared by all Movie schemas. Joi schemas are immutable, so
// .required() below creates a new schema and these rules stay optional.
const title = Joi.string().trim().min(1).max(MAX_TEXT_LENGTH);
const director = Joi.string().trim().min(1).max(MAX_TEXT_LENGTH);
const year = Joi.number()
  .strict() // the string "2010" is a wrong data type, not a year
  .integer()
  .min(FIRST_FILM_YEAR)
  .custom(notAfterMaximumYear);

// A body that is not a JSON object, for example [] or "text".
const bodyMessages = {
  "object.base": "request body must be a JSON object",
};

// POST and PUT: a complete movie.
export const movieCreateSchema = Joi.object({
  title: title.required(),
  director: director.required(),
  year: year.required(),
})
  .unknown(false)
  .messages(bodyMessages);

// PATCH: any combination of the same fields, but at least one of them.
// .min(1) rejects an empty object {}.
export const movieUpdateSchema = Joi.object({ title, director, year })
  .min(1)
  .unknown(false)
  .messages({
    ...bodyMessages,
    "object.min": "send at least one of title, director or year",
  });

// GET /movies query parameters (all optional). Query values always arrive as
// text, so Joi converts year and minYear to numbers here. Other query
// parameters are ignored, as before.
export const movieQuerySchema = Joi.object({
  director: Joi.string().trim().min(1).max(MAX_TEXT_LENGTH),
  year: Joi.number().integer().min(0).max(9999),
  minYear: Joi.number().integer().min(0).max(9999),
  sortBy: Joi.string().valid("id", "year", "title").default("id"),
}).unknown(true);
