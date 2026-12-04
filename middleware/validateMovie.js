// Route-level middleware that runs a Movie Joi schema against req.body.
//
// validateMovie(schema) returns the middleware function that Express uses:
//   router.post("/", authenticate, validateMovie(movieCreateSchema), addMovie);
// The checking itself is shared with the /auth routes in validateBody.js;
// invalid Movie data gets 400 VALIDATION_ERROR "Movie data is invalid".
import validateBody from "./validateBody.js";

export default function validateMovie(schema) {
  return validateBody(schema, "Movie data is invalid");
}
