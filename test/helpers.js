// Shared setup for the API tests (movies.test.js and auth.test.js).
//
// The tests use their own database, backend_course_test, so they never touch
// the movies or users in backend_course. Before the tests of a file run, the
// users table is dropped and database.sql is executed in the test database,
// so every test file starts from the same five movies and no users.
// The connection settings and the JWT secret come from .env.
// npm test runs the test files one at a time, because they share the test
// database.
import assert from "node:assert/strict";
import fs from "node:fs";
import { Client } from "pg";

process.env.NODE_ENV = "test";
process.env.PGDATABASE = "backend_course_test"; // set before dotenv: not overwritten
process.env.JWT_EXPIRES_IN = "1h"; // the tests check a one-hour lifetime

// Dynamic imports: static imports would run before the lines above, and
// config/db.js would then connect to the real database.
const { default: app } = await import("../app.js");
const { default: pool } = await import("../config/db.js");

export { pool };

const TEST_DATABASE = process.env.PGDATABASE;
let server;
let baseUrl;

// Creates the test database the first time the tests are run.
async function createTestDatabaseIfMissing() {
  const client = new Client({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: "postgres",
  });
  await client.connect();
  try {
    const result = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [TEST_DATABASE],
    );
    if (result.rows.length === 0) {
      await client.query(`CREATE DATABASE ${TEST_DATABASE}`);
    }
  } finally {
    await client.end();
  }
}

// Resets the test database and starts the API on a free port.
export async function startTestServer() {
  assert.equal(TEST_DATABASE, "backend_course_test"); // safety check
  await createTestDatabaseIfMissing();

  // Second safety check: the pool really is connected to the test database.
  const { rows } = await pool.query("SELECT current_database() AS name");
  assert.equal(rows[0].name, "backend_course_test");

  const sql = fs.readFileSync(
    new URL("../database.sql", import.meta.url),
    "utf8",
  );
  await pool.query("DROP TABLE IF EXISTS users");
  await pool.query(sql);

  server = app.listen(0); // any free port
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://localhost:${server.address().port}`;
  return baseUrl;
}

export async function stopTestServer() {
  server.close();
  await pool.end();
}

// Sends a request to the test server. With a token, the request has the
// header Authorization: Bearer <token>, like REST Client and Postman send it.
export async function request(method, urlPath, body, token) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  if (token) init.headers.Authorization = `Bearer ${token}`;

  const res = await fetch(baseUrl + urlPath, init);
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    text,
    body: text ? JSON.parse(text) : null,
  };
}

// Returns a request function that always sends this token, for example
// const asUser = withToken(userToken); await asUser("POST", "/movies", movie);
export function withToken(token) {
  return (method, urlPath, body) => request(method, urlPath, body, token);
}

// Registers a user through the API and returns a token from POST /auth/login.
// For an admin, the role is changed straight in PostgreSQL before the login,
// in the same way as in pgAdmin.
export async function createUserAndLogin(email, password, role = "user") {
  const registered = await request("POST", "/auth/register", {
    email,
    password,
  });
  assert.equal(registered.status, 201);

  if (role !== "user") {
    await pool.query("UPDATE users SET role = $1 WHERE email = $2", [
      role,
      email,
    ]);
  }

  const login = await request("POST", "/auth/login", { email, password });
  assert.equal(login.status, 200);
  return login.body.token;
}
