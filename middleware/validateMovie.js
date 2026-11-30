// Route-level middleware: checks the movie data in req.body before the
// Controller runs (hand-written rules from Week 2, moved out of app.js).
//   validateMovie(false) -> POST and PUT: title, director and year are required.
//   validateMovie(true)  -> PATCH: only the properties that are sent are checked.
import { errorBody } from "../utils/errorBody.js";

const FIRST_FILM_YEAR = 1888;
const MAX_TEXT_LENGTH = 200;
const MOVIE_FIELDS = ["title", "director", "year"];

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim().length > 0;

function validateText(body, field, partial, errors) {
  const value = body[field];
  if (!partial && value === undefined) {
    errors.push(`${field} is required`);
  } else if (value !== undefined && !isNonEmptyString(value)) {
    errors.push(`${field} must be a non-empty string`);
  } else if (value !== undefined && value.trim().length > MAX_TEXT_LENGTH) {
    errors.push(`${field} must be at most ${MAX_TEXT_LENGTH} characters`);
  }
}

function movieErrors(body, partial) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return ["request body must be a JSON object"];
  }

  const errors = [];
  const maximumYear = new Date().getFullYear() + 5;

  validateText(body, "title", partial, errors);
  validateText(body, "director", partial, errors);

  if (!partial && body.year === undefined) {
    errors.push("year is required");
  } else if (
    body.year !== undefined &&
    (!Number.isInteger(body.year) ||
      body.year < FIRST_FILM_YEAR ||
      body.year > maximumYear)
  ) {
    errors.push(
      `year must be an integer between ${FIRST_FILM_YEAR} and ${maximumYear}`,
    );
  }

  if (partial && MOVIE_FIELDS.every((field) => body[field] === undefined)) {
    errors.push("send at least one of title, director or year");
  }

  return errors;
}

// Copies only the known properties, trimmed, so extra properties in the
// request body (for example an "id") are never used.
function movieFields(body) {
  const fields = {};
  if (body.title !== undefined) fields.title = body.title.trim();
  if (body.director !== undefined) fields.director = body.director.trim();
  if (body.year !== undefined) fields.year = body.year;
  return fields;
}

export default function validateMovie(partial) {
  return (req, res, next) => {
    const errors = movieErrors(req.body ?? {}, partial);
    if (errors.length > 0) {
      return res
        .status(400)
        .json(errorBody("VALIDATION_ERROR", "Movie data is invalid", errors));
    }
    req.body = movieFields(req.body);
    next();
  };
}
