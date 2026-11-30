// Route-level middleware for GET /movies: runs movieQuerySchema against the
// optional query parameters director, year, minYear and sortBy before the
// Controller. The validated values (year as a number, sortBy with its default
// "id") are stored in res.locals.movieQuery, because req.query is read-only in
// Express 5.
import { movieQuerySchema } from "../validation/movieValidation.js";
import { errorBody } from "../utils/errorBody.js";

export default function validateMovieQuery(req, res, next) {
  const { error, value } = movieQuerySchema.validate(req.query, {
    abortEarly: false,
    errors: { wrap: { label: false } },
  });

  if (error) {
    const details = error.details.map((detail) => detail.message);
    return res
      .status(400)
      .json(
        errorBody("INVALID_QUERY", "Query parameters are invalid", details),
      );
  }

  res.locals.movieQuery = value;
  next();
}
