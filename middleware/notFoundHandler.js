// Fallback middleware: registered in app.js after all routes, so it only
// runs when no route matched the request. Sends a JSON 404 instead of
// Express's default HTML page.
import { errorBody } from "../utils/errorBody.js";

export default function notFoundHandler(req, res) {
  res
    .status(404)
    .json(errorBody("ROUTE_NOT_FOUND", "The requested route does not exist"));
}
