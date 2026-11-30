// Route-level middleware for every /movies/:id route.
//
// The id must be a positive whole number that fits in a PostgreSQL INTEGER.
// Invalid -> 400 Bad Request, and the Controller and the SQL never run.
// Valid   -> the numeric id is stored in res.locals.movieId and next() passes
//            the request on to the next function of the route.
import { errorBody } from "../utils/errorBody.js";

const MAX_DATABASE_INTEGER = 2147483647; // largest PostgreSQL INTEGER

export default function validateMovieId(req, res, next) {
  const { id } = req.params;
  const movieId = Number(id);

  if (!/^\d+$/.test(id) || movieId < 1 || movieId > MAX_DATABASE_INTEGER) {
    return res
      .status(400)
      .json(
        errorBody("INVALID_ID", "Movie id must be a positive whole number"),
      );
  }

  res.locals.movieId = movieId;
  next();
}
