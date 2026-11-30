// Error-handling middleware: four parameters, registered last in app.js.
//
// It receives
//  - a request body that is not valid JSON or is too large (from
//    express.json(), which allows 100 kB by default), and
//  - every error thrown in a route, for example a failed database query.
//    Express 5 forwards rejected promises of async handlers here by itself.
// The details of a server error are logged on the server only; the client
// gets a general 500 message.
import { errorBody } from "../utils/errorBody.js";

export default function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.type === "entity.parse.failed") {
    return res
      .status(400)
      .json(errorBody("INVALID_JSON", "Request body is not valid JSON"));
  }

  if (err.type === "entity.too.large") {
    return res
      .status(413)
      .json(errorBody("PAYLOAD_TOO_LARGE", "Request body is too large"));
  }

  console.error(err);
  res
    .status(500)
    .json(
      errorBody("INTERNAL_SERVER_ERROR", "An unexpected server error occurred"),
    );
}
