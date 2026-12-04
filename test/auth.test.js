// Automated tests for Week 6: registration, bcrypt, login, JWT,
// authentication and role-based authorization. Run with: npm test
//
// The tests follow the Week 6 test table:
//   register a new user                    -> 201, user created
//   inspect the user in PostgreSQL         -> bcrypt hash, not the password
//   login with correct credentials         -> 200, JWT returned
//   login with an incorrect password       -> 401
//   public route without a token           -> 200
//   protected route without a token        -> 401
//   protected route with a valid user token -> success
//   admin-only route with a user token     -> 403
//   admin-only route with an admin token   -> 204
// The tests share one server and one database, so they run in order.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import {
  pool,
  startTestServer,
  stopTestServer,
  request,
  createUserAndLogin,
} from "./helpers.js";

const JOE = { email: "joe@example.com", password: "mySecret123" };
const newMovie = { title: "Arrival", director: "Denis Villeneuve", year: 2016 };

let baseUrl;
let joeToken; // set by the login test below
let adminToken;

before(async () => {
  baseUrl = await startTestServer();
  adminToken = await createUserAndLogin(
    "admin@example.com",
    "admin-password-1",
    "admin",
  );
});

after(stopTestServer);

// Reads a user straight from PostgreSQL, without the API.
async function databaseUser(email) {
  const result = await pool.query("SELECT * FROM users WHERE email = $1", [
    email,
  ]);
  return result.rows[0];
}

async function movieCount() {
  const result = await pool.query("SELECT COUNT(*)::int AS count FROM movies");
  return result.rows[0].count;
}

// Base64url-encodes a JSON object, like the header and payload of a JWT.
const base64url = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/* ---------- Registration ---------- */

test("register a new user: 201 with the user, without the password or hash", async () => {
  const res = await request("POST", "/auth/register", JOE);
  assert.equal(res.status, 201);
  assert.deepEqual(Object.keys(res.body).sort(), [
    "createdAt",
    "email",
    "id",
    "role",
  ]);
  assert.equal(res.body.email, "joe@example.com");
  assert.equal(res.body.role, "user"); // the default role
  assert.ok(!res.text.includes(JOE.password));
  assert.ok(!res.text.includes("password"));
});

test("the users table stores a bcrypt hash, not the password", async () => {
  const user = await databaseUser(JOE.email);
  assert.equal(user.role, "user");
  assert.notEqual(user.password_hash, JOE.password);
  assert.match(user.password_hash, /^\$2b\$10\$[./A-Za-z0-9]{53}$/); // bcrypt, cost 10
  assert.equal(await bcrypt.compare(JOE.password, user.password_hash), true);
  assert.equal(
    await bcrypt.compare("wrong-password", user.password_hash),
    false,
  );
});

test("the same password gives a different hash for every user (salt)", async () => {
  await request("POST", "/auth/register", {
    email: "anna@example.com",
    password: JOE.password,
  });
  const joe = await databaseUser(JOE.email);
  const anna = await databaseUser("anna@example.com");
  assert.notEqual(joe.password_hash, anna.password_hash);
});

test("registering the same user again returns 409, also in other letter case", async () => {
  for (const email of [JOE.email, "  JOE@Example.COM "]) {
    const res = await request("POST", "/auth/register", {
      email,
      password: "anotherPassword1",
    });
    assert.equal(res.status, 409, email);
    assert.deepEqual(res.body, {
      error: {
        code: "EMAIL_ALREADY_REGISTERED",
        message: "A user with this email already exists",
      },
    });
  }
  const count = await pool.query("SELECT COUNT(*)::int AS n FROM users");
  assert.equal(count.rows[0].n, 3); // admin, joe and anna only
});

test("registration checks that the required data is present and valid", async () => {
  const missing = await request("POST", "/auth/register", {});
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.body.error, {
    code: "VALIDATION_ERROR",
    message: "User data is invalid",
    details: ["email is required", "password is required"],
  });

  const invalid = await request("POST", "/auth/register", {
    email: "not-an-email",
    password: "short",
  });
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.body.error.details, [
    "email must be a valid email",
    "password length must be at least 8 characters long",
  ]);

  // Four emoji are 8 UTF-16 code units, but only 4 characters.
  const emoji = await request("POST", "/auth/register", {
    email: "emoji@example.com",
    password: "😀😀😀😀",
  });
  assert.equal(emoji.status, 400);
  assert.deepEqual(emoji.body.error.details, [
    "password length must be at least 8 characters long",
  ]);

  const tooLong = await request("POST", "/auth/register", {
    email: "long@example.com",
    password: "x".repeat(73), // bcrypt only uses 72 bytes
  });
  assert.deepEqual(tooLong.body.error.details, [
    "password must be at most 72 bytes long",
  ]);
});

test("a client cannot register itself as an admin", async () => {
  const res = await request("POST", "/auth/register", {
    email: "mallory@example.com",
    password: "password123",
    role: "admin",
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, ["role is not allowed"]);
  assert.equal(await databaseUser("mallory@example.com"), undefined);
});

/* ---------- Login ---------- */

test("login with correct credentials returns a JWT", async () => {
  const res = await request("POST", "/auth/login", JOE);
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body), ["token"]);
  assert.match(res.body.token, /^[\w-]+\.[\w-]+\.[\w-]+$/); // header.payload.signature
  joeToken = res.body.token;
});

test("the JWT holds id, email and role, expires in one hour and has no secrets", async () => {
  const { header, payload } = jwt.decode(joeToken, { complete: true });
  const user = await databaseUser(JOE.email);

  assert.equal(header.alg, "HS256");
  assert.deepEqual(Object.keys(payload).sort(), [
    "email",
    "exp",
    "iat",
    "id",
    "role",
  ]);
  assert.equal(payload.id, user.id);
  assert.equal(payload.email, "joe@example.com");
  assert.equal(payload.role, "user");
  assert.equal(payload.exp - payload.iat, 60 * 60);

  // Signed, not encrypted: anyone can read the payload, so it must not
  // contain the password or the hash.
  const readable = Buffer.from(joeToken.split(".")[1], "base64url").toString();
  assert.ok(!readable.includes(JOE.password));
  assert.ok(!readable.includes(user.password_hash));
});

test("login with an incorrect password returns 401", async () => {
  const res = await request("POST", "/auth/login", {
    email: JOE.email,
    password: "wrongPassword",
  });
  assert.equal(res.status, 401);
  assert.deepEqual(res.body, {
    error: {
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
    },
  });
});

test("login with an unknown user returns the same 401", async () => {
  const res = await request("POST", "/auth/login", {
    email: "nobody@example.com",
    password: JOE.password,
  });
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, "INVALID_CREDENTIALS");
  assert.equal(res.body.error.message, "Invalid email or password");
});

test("login works with the email in another letter case", async () => {
  const res = await request("POST", "/auth/login", {
    email: "Joe@Example.com",
    password: JOE.password,
  });
  assert.equal(res.status, 200);
});

test("login without a password returns 400", async () => {
  const res = await request("POST", "/auth/login", { email: JOE.email });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, ["password is required"]);
});

test("a password longer than 72 bytes never logs in (bcrypt ignores the rest)", async () => {
  const user = { email: "max72@example.com", password: "p".repeat(72) };
  const registered = await request("POST", "/auth/register", user);
  assert.equal(registered.status, 201);

  const exact = await request("POST", "/auth/login", user);
  assert.equal(exact.status, 200);

  // bcrypt would compare only the first 72 bytes, so this would match.
  const longer = await request("POST", "/auth/login", {
    email: user.email,
    password: user.password + "extra",
  });
  assert.equal(longer.status, 401);
  assert.equal(longer.body.error.code, "INVALID_CREDENTIALS");

  const veryLong = await request("POST", "/auth/login", {
    email: user.email,
    password: "p".repeat(5000),
  });
  assert.equal(veryLong.status, 401);
});

/* ---------- Authentication: public and protected routes ---------- */

test("public route without a token: GET /movies succeeds", async () => {
  const res = await request("GET", "/movies");
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 5);
  assert.equal((await request("GET", "/movies/1")).status, 200);
});

test("protected route without a token returns 401 and changes nothing", async () => {
  const before = await movieCount();

  const res = await request("POST", "/movies", newMovie);
  assert.equal(res.status, 401);
  assert.deepEqual(res.body, {
    error: {
      code: "AUTH_REQUIRED",
      message:
        "Log in and send the token in the header Authorization: Bearer <token>",
    },
  });
  assert.equal(res.headers.get("www-authenticate"), 'Bearer realm="movie-api"');

  for (const [method, path] of [
    ["PUT", "/movies/1"],
    ["PATCH", "/movies/1"],
    ["DELETE", "/movies/1"],
  ]) {
    const other = await request(method, path, { year: 2000 });
    assert.equal(other.status, 401, `${method} ${path}`);
  }
  assert.equal(await movieCount(), before);
});

test("authentication runs before validation: invalid data without a token is 401", async () => {
  const res = await request("POST", "/movies", { title: "" });
  assert.equal(res.status, 401);
});

test("an invalid token returns 401 INVALID_TOKEN", async () => {
  const [header, payload, signature] = joeToken.split(".");
  const decoded = jwt.decode(joeToken);

  const invalidTokens = {
    "random text": "not-a-real-token",
    "signed with another secret": jwt.sign(decoded, "someone-elses-secret"),
    // Changing the role in the payload breaks the signature.
    "role changed to admin": `${header}.${base64url({ ...decoded, role: "admin" })}.${signature}`,
    // An unsigned token: only HS256 is accepted.
    'algorithm "none"': `${base64url({ alg: "none", typ: "JWT" })}.${payload}.`,
  };

  for (const [name, token] of Object.entries(invalidTokens)) {
    const res = await request("POST", "/movies", newMovie, token);
    assert.equal(res.status, 401, name);
    assert.equal(res.body.error.code, "INVALID_TOKEN", name);
  }
});

test("an expired token returns 401 TOKEN_EXPIRED", async () => {
  const { id, email, role } = jwt.decode(joeToken);
  const oneMinuteAgo = Math.floor(Date.now() / 1000) - 60;
  const expired = jwt.sign(
    { id, email, role, exp: oneMinuteAgo },
    process.env.JWT_SECRET,
  );

  const res = await request("POST", "/movies", newMovie, expired);
  assert.equal(res.status, 401);
  assert.deepEqual(res.body.error, {
    code: "TOKEN_EXPIRED",
    message: "The token has expired, log in again",
  });
});

test("the Authorization header must use the Bearer scheme", async () => {
  for (const header of [`Token ${joeToken}`, joeToken, "Bearer", "Bearer "]) {
    const res = await fetch(`${baseUrl}/movies`, {
      method: "POST",
      headers: { Authorization: header, "Content-Type": "application/json" },
      body: JSON.stringify(newMovie),
    });
    assert.equal(res.status, 401, header);
    assert.equal((await res.json()).error.code, "AUTH_REQUIRED", header);
  }
});

/* ---------- Protected routes with a valid user token ---------- */

let createdId;

test("protected route with a valid user token: POST creates a movie", async () => {
  const res = await request("POST", "/movies", newMovie, joeToken);
  assert.equal(res.status, 201);
  assert.equal(res.body.title, "Arrival");
  createdId = res.body.id;
});

test("protected routes with a valid user token: PUT and PATCH succeed", async () => {
  const put = await request(
    "PUT",
    `/movies/${createdId}`,
    { ...newMovie, title: "Arrival (2016)" },
    joeToken,
  );
  assert.equal(put.status, 200);
  assert.equal(put.body.title, "Arrival (2016)");

  const patch = await request(
    "PATCH",
    `/movies/${createdId}`,
    { year: 2017 },
    joeToken,
  );
  assert.equal(patch.status, 200);
  assert.equal(patch.body.year, 2017);
});

test("with a valid token the validation still runs: invalid data is 400", async () => {
  const res = await request("POST", "/movies", { title: "" }, joeToken);
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "VALIDATION_ERROR");
});

/* ---------- Authorization: admin-only DELETE ---------- */

test("admin-only route with a user token returns 403 and keeps the movie", async () => {
  const res = await request(
    "DELETE",
    `/movies/${createdId}`,
    undefined,
    joeToken,
  );
  assert.equal(res.status, 403);
  assert.deepEqual(res.body, {
    error: {
      code: "FORBIDDEN",
      message: "This operation requires the role admin",
    },
  });
  assert.equal((await request("GET", `/movies/${createdId}`)).status, 200);
});

test("authorization runs before validation: a user gets 403 even for a bad id", async () => {
  const res = await request("DELETE", "/movies/abc", undefined, joeToken);
  assert.equal(res.status, 403);
});

test("admin-only route with an admin token succeeds with 204", async () => {
  const res = await request(
    "DELETE",
    `/movies/${createdId}`,
    undefined,
    adminToken,
  );
  assert.equal(res.status, 204);
  assert.equal((await request("GET", `/movies/${createdId}`)).status, 404);
});

/* ---------- Role change in PostgreSQL ---------- */

test("after a role change an old token keeps the old role until a new login", async () => {
  const oldToken = joeToken;
  await pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [
    JOE.email,
  ]);

  // The old token was signed when Joe was a user, and it still says so.
  assert.equal(jwt.decode(oldToken).role, "user");
  const withOldToken = await request(
    "DELETE",
    "/movies/5",
    undefined,
    oldToken,
  );
  assert.equal(withOldToken.status, 403);

  // A new login creates a new token with the new role.
  const login = await request("POST", "/auth/login", JOE);
  const newToken = login.body.token;
  assert.equal(jwt.decode(newToken).role, "admin");
  const withNewToken = await request(
    "DELETE",
    "/movies/5",
    undefined,
    newToken,
  );
  assert.equal(withNewToken.status, 204);
});

/* ---------- GET /auth/me (optional extension) ---------- */

test("GET /auth/me returns the logged-in user from the database", async () => {
  const res = await request("GET", "/auth/me", undefined, adminToken);
  assert.equal(res.status, 200);
  assert.equal(res.body.email, "admin@example.com");
  assert.equal(res.body.role, "admin");
  assert.equal(res.body.password_hash, undefined);

  // GET /auth/me reads the role from the database, so it already shows the
  // new role of Joe, even with his old token.
  const joe = await request("GET", "/auth/me", undefined, joeToken);
  assert.equal(joe.body.role, "admin");
});

test("GET /auth/me without a token returns 401", async () => {
  const res = await request("GET", "/auth/me");
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, "AUTH_REQUIRED");
});
