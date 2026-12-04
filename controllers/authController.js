// Auth Controller: the HTTP side of /auth/register, /auth/login and /auth/me.
//
// When a Controller runs, the middleware in routes/auth.js has already
// checked the request:
//   req.body  - the validated email (trimmed, lowercase) and password
//   req.user  - the verified user from the JWT (GET /auth/me, authenticate)
// The SQL is in models/userModel.js. Express 5 sends a rejected promise (for
// example a database error) to the error-handling middleware by itself.
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import * as userModel from "../models/userModel.js";
import { JWT_SECRET, JWT_EXPIRES_IN, JWT_ALGORITHM } from "../config/jwt.js";
import { MAX_PASSWORD_BYTES } from "../validation/authValidation.js";
import { errorBody } from "../utils/errorBody.js";

// bcrypt cost factor: 2^10 rounds. Higher is slower for an attacker who tries
// to guess passwords, but also slower for every login.
const SALT_ROUNDS = 10;

// PostgreSQL error code for a UNIQUE constraint violation.
const UNIQUE_VIOLATION = "23505";

// Compared against when the email is unknown, so a login with an unknown
// email takes as long as a login with a wrong password. Otherwise the
// response time would tell an attacker which emails are registered.
const dummyPasswordHash = bcrypt.hash("not-a-real-password", SALT_ROUNDS);

function sendEmailTaken(res) {
  return res
    .status(409)
    .json(
      errorBody(
        "EMAIL_ALREADY_REGISTERED",
        "A user with this email already exists",
      ),
    );
}

// POST /auth/register -> 201 Created with the new user (never the password
// or the hash), 409 Conflict if the email is taken, 400 from validation
export async function register(req, res) {
  const { email, password } = req.body;

  if (await userModel.findByEmail(email)) return sendEmailTaken(res);

  // bcrypt creates a random salt and stores it inside the hash, so two users
  // with the same password still get different hashes.
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  try {
    const user = await userModel.create(email, passwordHash);
    res.status(201).json(user);
  } catch (error) {
    // Two registrations with the same email at the same moment: the UNIQUE
    // constraint of the users table stops the second one.
    if (error.code === UNIQUE_VIOLATION) return sendEmailTaken(res);
    throw error;
  }
}

// POST /auth/login -> 200 OK with a JWT, or 401 Unauthorized
export async function login(req, res) {
  const { email, password } = req.body;

  const user = await userModel.findByEmail(email);

  // bcrypt.compare hashes the given password with the salt stored in the
  // hash and compares the results. The stored hash is never "decrypted".
  // bcrypt ignores everything after 72 bytes, so a longer password is always
  // wrong: registration does not allow passwords longer than that.
  const passwordMatches =
    Buffer.byteLength(password, "utf8") <= MAX_PASSWORD_BYTES &&
    (await bcrypt.compare(
      password,
      user ? user.password_hash : await dummyPasswordHash,
    ));

  // The same answer for an unknown email and a wrong password, so the
  // response does not reveal which emails have an account.
  if (!user || !passwordMatches) {
    return res
      .status(401)
      .json(errorBody("INVALID_CREDENTIALS", "Invalid email or password"));
  }

  // The payload is signed, not encrypted: anyone who has the token can read
  // it. It holds only what the backend needs to identify the user and check
  // the role - never the password or the hash.
  const payload = { id: user.id, email: user.email, role: user.role };
  const token = jwt.sign(payload, JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: JWT_EXPIRES_IN, // adds the "exp" claim, for example 1 hour
  });

  res.json({ token });
}

// GET /auth/me -> 200 OK with the logged-in user, read from the database
export async function getCurrentUser(req, res) {
  const user = await userModel.findById(req.user.id);
  if (!user) {
    return res
      .status(404)
      .json(
        errorBody("USER_NOT_FOUND", "The user of this token no longer exists"),
      );
  }
  res.json(user);
}
