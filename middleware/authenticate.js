// Authentication middleware: WHO is sending the request?
//
// Runs before every protected Controller. It
//   1. reads the Authorization header,
//   2. checks that it contains a Bearer token: "Authorization: Bearer <JWT>",
//   3. extracts the token,
//   4. verifies the signature and the expiry time with the JWT secret,
//   5. stores the verified user information in req.user, and
//   6. calls next().
// A missing, invalid or expired token gets 401 Unauthorized, and the request
// never reaches the validation, the Controller or the database.
//
// The token is checked without a database query: the signature proves that
// this server created the payload and that nobody has changed it since.
import jwt from "jsonwebtoken";
import { JWT_SECRET, JWT_ALGORITHM } from "../config/jwt.js";
import { errorBody } from "../utils/errorBody.js";

function sendUnauthorized(res, code, message) {
  // RFC 6750: a 401 response tells the client which scheme to use.
  res.set("WWW-Authenticate", 'Bearer realm="movie-api"');
  return res.status(401).json(errorBody(code, message));
}

export default function authenticate(req, res, next) {
  const header = req.get("Authorization");

  // "Bearer" is case-insensitive (RFC 6750), the token is one word after it.
  const match = /^Bearer +(\S+)$/i.exec(header ?? "");
  if (!match) {
    return sendUnauthorized(
      res,
      "AUTH_REQUIRED",
      "Log in and send the token in the header Authorization: Bearer <token>",
    );
  }
  const token = match[1];

  let payload;
  try {
    // Throws if the signature is wrong, the token is broken or expired, or
    // the token uses another algorithm (for example "none").
    payload = jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return sendUnauthorized(
        res,
        "TOKEN_EXPIRED",
        "The token has expired, log in again",
      );
    }
    return sendUnauthorized(res, "INVALID_TOKEN", "The token is not valid");
  }

  // Only tokens created by POST /auth/login have these claims.
  if (!Number.isInteger(payload.id) || typeof payload.role !== "string") {
    return sendUnauthorized(res, "INVALID_TOKEN", "The token is not valid");
  }

  req.user = { id: payload.id, email: payload.email, role: payload.role };
  next();
}
