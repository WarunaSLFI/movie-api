// Movie Controller: the HTTP side of every Movie endpoint.
//
// A Controller function reads what it needs from the request, calls the
// Movie Model and sends the response: status code, headers and JSON.
// It contains no SQL and no body validation. When a Controller runs, the
// middleware in routes/movies.js has already checked the request:
//   res.locals.movieId    - the validated numeric id (validateMovieId)
//   res.locals.movieQuery - the validated query parameters (validateMovieQuery)
//   req.body              - the validated, normalized movie data (validateMovie)
//
// Express 5 sends a rejected promise of an async handler (for example a
// database error) to the error-handling middleware automatically, so no
// try/catch is needed here.
import * as movieModel from "../models/movieModel.js";
import { errorBody } from "../utils/errorBody.js";

function sendMovieNotFound(res) {
  return res.status(404).json(errorBody("MOVIE_NOT_FOUND", "Movie not found"));
}

// GET /movies -> 200 OK with every movie, or the filtered/sorted list
export async function getMovies(req, res) {
  const movies = await movieModel.findAll(res.locals.movieQuery);
  res.json(movies); // an empty array is still 200 OK
}

// GET /movies/:id -> 200 OK with one movie, or 404 Not Found
export async function getMovieById(req, res) {
  const movie = await movieModel.findById(res.locals.movieId);
  if (!movie) return sendMovieNotFound(res);
  res.json(movie);
}

// POST /movies -> 201 Created with the new movie and a Location header
export async function addMovie(req, res) {
  const movie = await movieModel.create(req.body);
  res
    .status(201)
    .location(`${req.baseUrl}/${movie.id}`) // for example /movies/6
    .json(movie);
}

// PUT /movies/:id -> 200 OK with the replaced movie, or 404 Not Found
export async function replaceMovie(req, res) {
  const movie = await movieModel.replace(res.locals.movieId, req.body);
  if (!movie) return sendMovieNotFound(res);
  res.json(movie);
}

// PATCH /movies/:id -> 200 OK with the updated movie, or 404 Not Found
export async function updateMovie(req, res) {
  const movie = await movieModel.update(res.locals.movieId, req.body);
  if (!movie) return sendMovieNotFound(res);
  res.json(movie);
}

// DELETE /movies/:id -> 204 No Content (empty body), or 404 Not Found
export async function deleteMovie(req, res) {
  const deleted = await movieModel.remove(res.locals.movieId);
  if (!deleted) return sendMovieNotFound(res);
  res.status(204).end();
}
