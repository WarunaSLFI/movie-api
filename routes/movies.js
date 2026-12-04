// Movie Router: the API map of /movies.
//
// app.js mounts this Router at /movies, so "/" here means /movies and "/:id"
// means /movies/:id. Each route lists its request pipeline from left to
// right:
//   authenticate -> authorize -> validation -> Controller
//
// Access rules (Week 6):
//   GET            public, no token needed
//   POST           logged-in user (any role)
//   PUT / PATCH    logged-in user (any role)
//   DELETE         admin only
import { Router } from "express";
import {
  getMovies,
  getMovieById,
  addMovie,
  replaceMovie,
  updateMovie,
  deleteMovie,
} from "../controllers/movieController.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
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

router.post("/", authenticate, validateMovie(movieCreateSchema), addMovie);

router.put(
  "/:id",
  authenticate,
  validateMovieId,
  validateMovie(movieCreateSchema),
  replaceMovie,
);

router.patch(
  "/:id",
  authenticate,
  validateMovieId,
  validateMovie(movieUpdateSchema),
  updateMovie,
);

router.delete(
  "/:id",
  authenticate,
  authorize("admin"),
  validateMovieId,
  deleteMovie,
);

export default router;
