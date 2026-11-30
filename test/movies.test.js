// Automated tests for the database-backed Movie API. Run with: npm test
//
// The tests use their own database, backend_course_test, so they never touch
// the movies in backend_course. Before the tests run, database.sql is executed
// in the test database, so every run starts from the same five movies.
// The connection settings (host, port, user, password) come from .env.
// The tests share one server and one table, so they run in order.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Client } from "pg";

process.env.NODE_ENV = "test";
process.env.PGDATABASE = "backend_course_test"; // set before dotenv: not overwritten

// Dynamic imports: static imports would run before the two lines above, and
// config/db.js would then connect to the real database.
const { default: app } = await import("../app.js");
const { default: pool } = await import("../config/db.js");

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

before(async () => {
  assert.equal(TEST_DATABASE, "backend_course_test"); // safety check
  await createTestDatabaseIfMissing();
  const sql = fs.readFileSync(
    new URL("../database.sql", import.meta.url),
    "utf8",
  );
  await pool.query(sql);

  server = app.listen(0); // any free port
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
  server.close();
  await pool.end();
});

async function request(method, urlPath, body) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  const res = await fetch(baseUrl + urlPath, init);
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    text,
    body: text ? JSON.parse(text) : null,
  };
}

// Reads a row straight from PostgreSQL, without the API.
async function databaseRow(id) {
  const result = await pool.query("SELECT * FROM movies WHERE id = $1", [id]);
  return result.rows[0];
}

const titles = (list) => list.map((movie) => movie.title);
const notFound = {
  error: { code: "MOVIE_NOT_FOUND", message: "Movie not found" },
};
const maximumYear = new Date().getFullYear() + 5;

/* ---------- Database health ---------- */

test("GET /health/database returns the database time", async () => {
  const res = await request("GET", "/health/database");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "ok");
  assert.ok(!Number.isNaN(Date.parse(res.body.databaseTime)));
});

/* ---------- Read ---------- */

test("GET /movies returns the seeded rows as a JSON array", async () => {
  const res = await request("GET", "/movies");
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body));
  assert.equal(res.body.length, 5);
  assert.deepEqual(
    res.body.map((movie) => movie.id),
    [1, 2, 3, 4, 5],
  );
});

test("GET /movies/1 returns the correct movie with year, not release_year", async () => {
  const res = await request("GET", "/movies/1");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    id: 1,
    title: "Inception",
    director: "Christopher Nolan",
    year: 2010,
  });
});

test("GET /movies/999 returns a consistent 404 error", async () => {
  const res = await request("GET", "/movies/999");
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, notFound);
});

test("an id that is not a positive whole number returns 400", async () => {
  for (const id of ["abc", "0", "-1", "1.5", "99999999999"]) {
    const res = await request("GET", `/movies/${id}`);
    assert.equal(res.status, 400, `id ${id}`);
    assert.equal(res.body.error.code, "INVALID_ID");
  }
});

/* ---------- Query parameters ---------- */

test("director filter is case-insensitive", async () => {
  const res = await request("GET", "/movies?director=christopher%20nolan");
  assert.equal(res.status, 200);
  assert.deepEqual(titles(res.body), ["Inception", "Interstellar"]);
});

test("year filter returns the movies of that year", async () => {
  const res = await request("GET", "/movies?year=1999");
  assert.deepEqual(titles(res.body), ["The Matrix"]);
});

test("minYear returns movies from that year onwards", async () => {
  const res = await request("GET", "/movies?minYear=2010");
  assert.deepEqual(titles(res.body), ["Inception", "Parasite", "Interstellar"]);
});

test("sortBy=year sorts from oldest to newest", async () => {
  const res = await request("GET", "/movies?sortBy=year");
  assert.deepEqual(
    res.body.map((movie) => movie.year),
    [1999, 2001, 2010, 2014, 2019],
  );
});

test("sortBy=title sorts alphabetically", async () => {
  const res = await request("GET", "/movies?sortBy=title");
  assert.deepEqual(titles(res.body), [
    "Inception",
    "Interstellar",
    "Parasite",
    "Spirited Away",
    "The Matrix",
  ]);
});

test("filter and sort can be combined", async () => {
  const res = await request(
    "GET",
    "/movies?director=Christopher%20Nolan&sortBy=title",
  );
  assert.deepEqual(titles(res.body), ["Inception", "Interstellar"]);
});

test("no matching movies returns 200 with an empty array", async () => {
  const res = await request("GET", "/movies?director=Nobody");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, []);
});

test("a filter value with SQL in it is treated as plain text", async () => {
  const res = await request(
    "GET",
    `/movies?director=${encodeURIComponent("x' OR '1'='1")}`,
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, []);
});

test("invalid year and unsupported sortBy return 400", async () => {
  const res = await request("GET", "/movies?year=abc&sortBy=rating");
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "INVALID_QUERY");
  assert.deepEqual(res.body.error.details, [
    "year must be a number",
    "sortBy must be one of [id, year, title]",
  ]);
});

/* ---------- Create ---------- */

test("POST /movies creates a row and PostgreSQL generates the id", async () => {
  const res = await request("POST", "/movies", {
    title: "  Arrival  ", // Joi trims the text before it is stored
    director: "Denis Villeneuve",
    year: 2016,
  });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get("location"), "/movies/6");
  assert.deepEqual(res.body, {
    id: 6,
    title: "Arrival",
    director: "Denis Villeneuve",
    year: 2016,
  });

  // The new movie is a real row in the table.
  assert.deepEqual(await databaseRow(6), {
    id: 6,
    title: "Arrival",
    director: "Denis Villeneuve",
    release_year: 2016,
  });
});

test("POST /movies with invalid data returns all validation details", async () => {
  const res = await request("POST", "/movies", {
    title: "",
    year: "not a number",
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, {
    error: {
      code: "VALIDATION_ERROR",
      message: "Movie data is invalid",
      details: [
        "title is not allowed to be empty",
        "director is required",
        "year must be a number",
      ],
    },
  });
});

test("POST /movies with a missing required field returns 400", async () => {
  const res = await request("POST", "/movies", {
    title: "Dune",
    year: 2021,
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, ["director is required"]);
});

test("POST /movies with wrong data types returns 400", async () => {
  const res = await request("POST", "/movies", {
    title: 123,
    director: "Denis Villeneuve",
    year: "2021", // a string, not a number
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, [
    "title must be a string",
    "year must be a number",
  ]);
});

test("POST /movies with an unknown property returns 400", async () => {
  const res = await request("POST", "/movies", {
    id: 100, // the client cannot choose the id
    title: "Dune",
    director: "Denis Villeneuve",
    year: 2021,
    rating: 5,
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, [
    "id is not allowed",
    "rating is not allowed",
  ]);
});

test("POST /movies checks the year limits 1888 and current year + 5", async () => {
  const tooOld = await request("POST", "/movies", {
    title: "Older than film",
    director: "Nobody",
    year: 1887,
  });
  assert.equal(tooOld.status, 400);
  assert.deepEqual(tooOld.body.error.details, [
    "year must be greater than or equal to 1888",
  ]);

  const tooNew = await request("POST", "/movies", {
    title: "Far future",
    director: "Nobody",
    year: maximumYear + 1,
  });
  assert.equal(tooNew.status, 400);
  assert.deepEqual(tooNew.body.error.details, [
    `year must be less than or equal to ${maximumYear}`,
  ]);

  const decimal = await request("POST", "/movies", {
    title: "Half a year",
    director: "Nobody",
    year: 2000.5,
  });
  assert.equal(decimal.status, 400);
  assert.deepEqual(decimal.body.error.details, ["year must be an integer"]);
});

test("POST /movies rejects text longer than 255 characters", async () => {
  const res = await request("POST", "/movies", {
    title: "x".repeat(256),
    director: "   ", // only spaces: empty after trimming
    year: 2000,
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, [
    "title length must be less than or equal to 255 characters long",
    "director is not allowed to be empty",
  ]);
});

test("POST /movies with a body that is not a JSON object returns 400", async () => {
  const res = await request("POST", "/movies", ["Arrival"]);
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, [
    "request body must be a JSON object",
  ]);
});

test("POST /movies without a body returns the required-field errors", async () => {
  const res = await fetch(`${baseUrl}/movies`, { method: "POST" });
  assert.equal(res.status, 400);
  assert.deepEqual((await res.json()).error.details, [
    "title is required",
    "director is required",
    "year is required",
  ]);
});

test("invalid data never reaches the Controller or the database", async () => {
  // If validation ran after the Controller, the broken pool.query below
  // would turn these requests into 500 errors.
  const originalQuery = pool.query;
  pool.query = async () => {
    throw new Error("the database must not be called");
  };
  try {
    const invalidBody = await request("POST", "/movies", { title: "" });
    assert.equal(invalidBody.status, 400);
    assert.equal(invalidBody.body.error.code, "VALIDATION_ERROR");

    const invalidId = await request("PUT", "/movies/abc", { title: "" });
    assert.equal(invalidId.status, 400);
    assert.equal(invalidId.body.error.code, "INVALID_ID"); // id is checked first
  } finally {
    pool.query = originalQuery;
  }
});

test("POST /movies with broken JSON returns 400", async () => {
  const res = await request("POST", "/movies", '{ "title": ');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "INVALID_JSON");
});

/* ---------- Replace (PUT) ---------- */

test("PUT /movies/1 replaces all editable fields and keeps the id", async () => {
  const res = await request("PUT", "/movies/1", {
    title: "Inception: Updated Edition",
    director: "Christopher Nolan",
    year: 2011,
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    id: 1,
    title: "Inception: Updated Edition",
    director: "Christopher Nolan",
    year: 2011,
  });
  assert.equal((await databaseRow(1)).release_year, 2011);
});

test("PUT with an unknown property is rejected", async () => {
  const res = await request("PUT", "/movies/1", {
    title: "Inception",
    director: "Christopher Nolan",
    year: 2010,
    genre: "Sci-Fi",
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, ["genre is not allowed"]);
});

test("PUT with a missing property is rejected and nothing changes", async () => {
  const res = await request("PUT", "/movies/1", { title: "Inception" });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, [
    "director is required",
    "year is required",
  ]);
  assert.equal((await databaseRow(1)).title, "Inception: Updated Edition");
});

test("PUT on a missing movie returns 404", async () => {
  const res = await request("PUT", "/movies/999", {
    title: "Ghost",
    director: "Jerry Zucker",
    year: 1990,
  });
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, notFound);
});

/* ---------- Update (PATCH) ---------- */

test("PATCH changes only the properties that are sent", async () => {
  const res = await request("PATCH", "/movies/2", { year: 2000 });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    id: 2,
    title: "The Matrix",
    director: "The Wachowskis",
    year: 2000,
  });
});

test("PATCH can change several properties at once", async () => {
  const res = await request("PATCH", "/movies/2", {
    title: "The Matrix (1999)",
    year: 1999,
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await databaseRow(2), {
    id: 2,
    title: "The Matrix (1999)",
    director: "The Wachowskis",
    release_year: 1999,
  });
});

test("PATCH with an unknown property is rejected and nothing changes", async () => {
  const res = await request("PATCH", "/movies/2", {
    "title = 'hacked', id": 1,
    director: "Lana and Lilly Wachowski",
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, [
    "title = 'hacked', id is not allowed",
  ]);
  assert.deepEqual(await databaseRow(2), {
    id: 2,
    title: "The Matrix (1999)",
    director: "The Wachowskis",
    release_year: 1999,
  });
});

test("PATCH trims text and accepts the 255-character limit", async () => {
  const longTitle = "x".repeat(255);
  const res = await request("PATCH", "/movies/5", { title: ` ${longTitle} ` });
  assert.equal(res.status, 200);
  assert.equal(res.body.title, longTitle);
  assert.equal((await databaseRow(5)).title, longTitle);

  // Put the original title back for the tests below.
  await request("PATCH", "/movies/5", { title: "Spirited Away" });
});

test("PATCH with an empty body returns 400", async () => {
  const res = await request("PATCH", "/movies/2", {});
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, [
    "send at least one of title, director or year",
  ]);
});

test("PATCH with an invalid value returns 400", async () => {
  const res = await request("PATCH", "/movies/2", { director: "" });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details, [
    "director is not allowed to be empty",
  ]);
});

test("PATCH on a missing movie returns 404", async () => {
  const res = await request("PATCH", "/movies/999", { year: 2000 });
  assert.equal(res.status, 404);
});

/* ---------- Delete ---------- */

test("DELETE returns 204 with an empty body and removes the row", async () => {
  const res = await request("DELETE", "/movies/6");
  assert.equal(res.status, 204);
  assert.equal(res.text, "");
  assert.equal(await databaseRow(6), undefined);
});

test("deleting the same movie again returns 404", async () => {
  const res = await request("DELETE", "/movies/6");
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, notFound);
  assert.equal((await request("GET", "/movies/6")).status, 404);
});

test("a deleted movie's id is not reused by PostgreSQL", async () => {
  const res = await request("POST", "/movies", {
    title: "Alien",
    director: "Ridley Scott",
    year: 1979,
  });
  assert.equal(res.body.id, 7);
});

/* ---------- Error handling ---------- */

test("a database error reaches the error middleware as a 500", async () => {
  const originalQuery = pool.query;
  const originalConsoleError = console.error;
  pool.query = async () => {
    throw new Error("simulated database failure");
  };
  console.error = () => {}; // keep the test output clean
  try {
    const res = await request("GET", "/movies");
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected server error occurred",
      },
    });
  } finally {
    pool.query = originalQuery;
    console.error = originalConsoleError;
  }
});

test("unknown routes return a JSON 404", async () => {
  const res = await request("GET", "/does-not-exist");
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, {
    error: {
      code: "ROUTE_NOT_FOUND",
      message: "The requested route does not exist",
    },
  });
});
