// JWT configuration: the signing secret and the token lifetime.
//
// Both come from .env, so the secret is never written in the source code or
// committed to Git. The server refuses to start without a secret: signing
// tokens with an empty or default secret would make every token forgeable.
import "./env.js";

// The placeholder of .env.example is public on GitHub, so it is not accepted
// either.
const EXAMPLE_SECRET = "replace-with-a-long-random-secret";

if (!process.env.JWT_SECRET || process.env.JWT_SECRET === EXAMPLE_SECRET) {
  throw new Error(
    "JWT_SECRET is not set. Add your own secret to .env (see .env.example) and restart the server.",
  );
}

export const JWT_SECRET = process.env.JWT_SECRET;

// A time span such as "1h" or "15m". A plain number like "3600" would be read
// as milliseconds by jsonwebtoken, so always write the unit.
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1h";

// The tokens are signed with HMAC-SHA256. Only this algorithm is accepted
// when a token is verified, so a token with "alg": "none" is always rejected.
export const JWT_ALGORITHM = "HS256";
