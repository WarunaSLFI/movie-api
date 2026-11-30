// Movie Router: the API map of /movies.
//
// app.js mounts this Router at /movies, so "/" here means /movies and "/:id"
// means /movies/:id. Each route lists its request pipeline from left to
// right: first the middleware that checks the request, then the Controller.
import { Router } from "express";
import {
  getMovies,
  getMovieById,
  addMovie,
  replaceMovie,
  updateMovie,
  deleteMovie,
} from "../controllers/movieController.js";
import validateMovieId from "../middleware/validateMovieId.js";
import validateMovieQuery from "../middleware/validateMovieQuery.js";
import validateMovie from "../middleware/validateMovie.js";
import {
  movieCreateSchema,
  movieUpdateSchema,
} from "../validation/movieValidation.js";

const router = Router();

router.get("/", validateMovieQuery, getMovies);

router.get("/:id", validateMovieId, getMovieById);

router.post("/", validateMovie(movieCreateSchema), addMovie);

router.put(
  "/:id",
  validateMovieId,
  validateMovie(movieCreateSchema),
  replaceMovie,
);

router.patch(
  "/:id",
  validateMovieId,
  validateMovie(movieUpdateSchema),
  updateMovie,
);

router.delete("/:id", validateMovieId, deleteMovie);

export default router;
