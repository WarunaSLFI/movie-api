// Route-level middleware for GET /movies: checks the optional query
// parameters director, year, minYear and sortBy before the Controller runs.
// The checked values are stored in res.locals.movieQuery (in Express 5
// req.query is read-only).
import { errorBody } from "../utils/errorBody.js";

const SORT_FIELDS = ["id", "year", "title"];

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim().length > 0;

// A query parameter that should be a year: 1-4 digits. A repeated parameter
// (?year=1&year=2) arrives as an array and is rejected as well.
const isYearText = (value) =>
  typeof value === "string" && /^\d{1,4}$/.test(value.trim());

export default function validateMovieQuery(req, res, next) {
  const { director, year, minYear, sortBy = "id" } = req.query;
  const errors = [];

  if (director !== undefined && !isNonEmptyString(director)) {
    errors.push(
      "director must be a non-empty value, for example ?director=Christopher Nolan",
    );
  }
  if (year !== undefined && !isYearText(year)) {
    errors.push("year must be a whole number, for example ?year=2010");
  }
  if (minYear !== undefined && !isYearText(minYear)) {
    errors.push("minYear must be a whole number, for example ?minYear=2000");
  }
  if (!SORT_FIELDS.includes(sortBy)) {
    errors.push(`sortBy must be one of: ${SORT_FIELDS.join(", ")}`);
  }

  if (errors.length > 0) {
    return res
      .status(400)
      .json(errorBody("INVALID_QUERY", "Query parameters are invalid", errors));
  }

  res.locals.movieQuery = {
    director: director?.trim(),
    year: year === undefined ? undefined : Number(year),
    minYear: minYear === undefined ? undefined : Number(minYear),
    sortBy,
  };
  next();
}
