// Route-level middleware that runs a Joi schema against req.body.
//
// validateMovie(schema) returns the middleware function that Express uses:
//   router.post("/", validateMovie(movieCreateSchema), addMovie);
// The schema says WHAT is valid; this middleware decides WHEN it is checked
// (before the Controller) and WHAT HAPPENS when the data is invalid (400).
import { errorBody } from "../utils/errorBody.js";

const joiOptions = {
  abortEarly: false, // collect all validation errors, not only the first one
  errors: { wrap: { label: false } }, // title is required, not "title" is required
};

export default function validateMovie(schema) {
  return (req, res, next) => {
    // Express 5 leaves req.body undefined when no JSON body was sent.
    const { error, value } = schema.validate(req.body ?? {}, joiOptions);

    if (error) {
      const details = error.details.map((detail) => detail.message);
      return res
        .status(400)
        .json(errorBody("VALIDATION_ERROR", "Movie data is invalid", details));
    }

    // The validated and normalized value (for example trimmed strings)
    // replaces the original body, so the Controller only sees clean data.
    req.body = value;
    next();
  };
}
