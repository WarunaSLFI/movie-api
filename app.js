// Load .env first: db.js reads process.env when it creates the pool.
require("dotenv").config({ quiet: true });

const express = require("express");
const morgan = require("morgan");
const pool = require("./db");

const app = express();
const PORT = Number(process.env.PORT) || 3001;

// Week 4: the movies are stored in the PostgreSQL table "movies"
// (database.sql), not in a JavaScript array. The data survives restarts of
// this Node.js process.

const FIRST_FILM_YEAR = 1888; // Roundhay Garden Scene, the oldest surviving film
const MAX_TEXT_LENGTH = 200; // VARCHAR(200) in database.sql
const MAX_DATABASE_INTEGER = 2147483647; // largest value of a PostgreSQL INTEGER

// The columns of every movie response. "release_year AS year" keeps the JSON
// property name "year", so the API looks the same as before the database.
const MOVIE_COLUMNS = "id, title, director, release_year AS year";

// API property -> database column. This server-defined allow-list is the only
// source of column names that ever become part of SQL text (PATCH).
const allowedFields = {
  title: "title",
  director: "director",
  year: "release_year",
};
const MOVIE_FIELDS = Object.keys(allowedFields);

// sortBy value -> ORDER BY expression. Column names cannot be sent as $1
// parameters, so only these fixed expressions are allowed. "id" is the
// tie-breaker, so movies with the same year or title keep a stable order.
const SORT_ORDERS = {
  id: "id",
  year: "release_year, id",
  title: "title, id",
};

/* ---------- Helpers ---------- */

// Every error response has the same shape:
// { "error": { "code": "...", "message": "...", "details": [...] } }
function errorBody(code, message, details) {
  const error = { code, message };
  if (details) error.details = details;
  return { error };
}

function sendMovieNotFound(res) {
  return res.status(404).json(errorBody("MOVIE_NOT_FOUND", "Movie not found"));
}

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim().length > 0;

// A query parameter that should be a year: 1-4 digits. A repeated parameter
// (?year=1&year=2) arrives as an array and is rejected as well.
const isYearText = (value) =>
  typeof value === "string" && /^\d{1,4}$/.test(value.trim());

/* ---------- Validation ---------- */

function validateText(body, field, partial, errors) {
  const value = body[field];
  if (!partial && value === undefined) {
    errors.push(`${field} is required`);
  } else if (value !== undefined && !isNonEmptyString(value)) {
    errors.push(`${field} must be a non-empty string`);
  } else if (value !== undefined && value.trim().length > MAX_TEXT_LENGTH) {
    errors.push(`${field} must be at most ${MAX_TEXT_LENGTH} characters`);
  }
}

// Returns a list of validation errors. An empty list means the body is valid.
//   partial = false -> POST and PUT: title, director and year are required.
//   partial = true  -> PATCH: only the properties that are sent are checked.
// Values such as "" or 0 were sent by the client and must be validated, so
// every check compares with undefined instead of using a truthy/falsy test.
function validateMovie(body, partial = false) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return ["request body must be a JSON object"];
  }

  const errors = [];
  const maximumYear = new Date().getFullYear() + 5;

  validateText(body, "title", partial, errors);
  validateText(body, "director", partial, errors);

  if (!partial && body.year === undefined) {
    errors.push("year is required");
  } else if (
    body.year !== undefined &&
    (!Number.isInteger(body.year) ||
      body.year < FIRST_FILM_YEAR ||
      body.year > maximumYear)
  ) {
    errors.push(
      `year must be an integer between ${FIRST_FILM_YEAR} and ${maximumYear}`,
    );
  }

  // A PATCH that contains none of the movie properties would change nothing.
  if (partial && MOVIE_FIELDS.every((field) => body[field] === undefined)) {
    errors.push("send at least one of title, director or year");
  }

  return errors;
}

// Copies only the known properties, so extra properties in the request body
// (for example an "id") are never used.
function movieFields(body) {
  const fields = {};
  if (body.title !== undefined) fields.title = body.title.trim();
  if (body.director !== undefined) fields.director = body.director.trim();
  if (body.year !== undefined) fields.year = body.year;
  return fields;
}

// Validates the query parameters of GET /movies.
function validateMovieQuery({ director, year, minYear, sortBy }) {
  const errors = [];

  if (director !== undefined && !isNonEmptyString(director)) {
    errors.push(
      "director must be a non-empty value, for example ?director=Christopher Nolan",
    );
  }
  if (year !== undefined && !isYearText(year)) {
    errors.push("year must be a whole number, for example ?year=2010");
  }
  if (minYear !== undefined && !isYearText(minYear)) {
    errors.push("minYear must be a whole number, for example ?minYear=2000");
  }
  if (sortBy !== undefined && !Object.hasOwn(SORT_ORDERS, sortBy)) {
    errors.push(
      `sortBy must be one of: ${Object.keys(SORT_ORDERS).join(", ")}`,
    );
  }

  return errors;
}

/* ---------- Middleware ---------- */

// Hand-written logger from Week 2 (Task 4.2). Off by default because Morgan
// does the same job; `node app.js --simple-logger` switches it on.
function simpleLogger(req, res, next) {
  console.log(req.method, req.originalUrl);
  next();
}

// Route-level middleware: runs validateMovie() before the route handler and
// stops the request with 400 if the movie data is invalid.
function requireValidMovie(partial) {
  return (req, res, next) => {
    const errors = validateMovie(req.body ?? {}, partial);
    if (errors.length > 0) {
      return res
        .status(400)
        .json(errorBody("VALIDATION_ERROR", "Movie data is invalid", errors));
    }
    next();
  };
}

// Route-level middleware for /movies/:id: the id must be a whole number that
// fits in a PostgreSQL INTEGER. Otherwise 400, before any SQL is run.
function requireValidId(req, res, next) {
  const { id } = req.params;
  const number = Number(id);
  if (!/^\d+$/.test(id) || number < 1 || number > MAX_DATABASE_INTEGER) {
    return res
      .status(400)
      .json(
        errorBody("INVALID_ID", "Movie id must be a positive whole number"),
      );
  }
  req.movieId = number;
  next();
}

if (process.argv.includes("--simple-logger")) {
  app.use(simpleLogger);
}

// Morgan is registered before express.json() on purpose, so it also logs the
// 400 responses for request bodies that are not valid JSON.
app.use(morgan("dev", { skip: () => process.env.NODE_ENV === "test" }));
app.use(express.json());

/* ---------- Database health ---------- */

// GET /health/database -> 200 OK with the database time, if SQL can be run
app.get("/health/database", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT NOW() AS database_time");

    res.json({
      status: "ok",
      databaseTime: result.rows[0].database_time,
    });
  } catch (error) {
    next(error);
  }
});

/* ---------- Movie routes ---------- */

// GET /movies -> 200 OK with every movie, or the filtered/sorted list
// Optional query parameters: director, year, minYear, sortBy (id | year | title)
app.get("/movies", async (req, res, next) => {
  const errors = validateMovieQuery(req.query);
  if (errors.length > 0) {
    return res
      .status(400)
      .json(errorBody("INVALID_QUERY", "Query parameters are invalid", errors));
  }

  const { director, year, minYear, sortBy = "id" } = req.query;

  // The filter values go into the values array and are sent as $1, $2, ...
  // parameters. Only fixed SQL text is joined into the query string.
  const conditions = [];
  const values = [];

  if (director !== undefined) {
    values.push(director.trim());
    conditions.push(`LOWER(director) = LOWER($${values.length})`);
  }
  if (year !== undefined) {
    values.push(Number(year));
    conditions.push(`release_year = $${values.length}`);
  }
  if (minYear !== undefined) {
    values.push(Number(minYear));
    conditions.push(`release_year >= $${values.length}`);
  }

  const where =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  try {
    const result = await pool.query(
      `SELECT ${MOVIE_COLUMNS}
       FROM movies
       ${where}
       ORDER BY ${SORT_ORDERS[sortBy]}`,
      values,
    );

    res.json(result.rows); // an empty array is still 200 OK
  } catch (error) {
    next(error);
  }
});

// GET /movies/:id -> 200 OK with one movie, 400 or 404
app.get("/movies/:id", requireValidId, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT ${MOVIE_COLUMNS}
       FROM movies
       WHERE id = $1`,
      [req.movieId],
    );

    if (result.rows.length === 0) return sendMovieNotFound(res);
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

// POST /movies -> 201 Created with the new movie, or 400 Bad Request
// PostgreSQL generates the id (GENERATED ALWAYS AS IDENTITY).
app.post("/movies", requireValidMovie(false), async (req, res, next) => {
  const { title, director, year } = movieFields(req.body);

  try {
    const result = await pool.query(
      `INSERT INTO movies (title, director, release_year)
       VALUES ($1, $2, $3)
       RETURNING ${MOVIE_COLUMNS}`,
      [title, director, year],
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

// PUT /movies/:id -> 200 OK with the replaced movie, 400 or 404
// Replaces the whole movie: every editable column gets a new value.
app.put(
  "/movies/:id",
  requireValidId,
  requireValidMovie(false),
  async (req, res, next) => {
    const { title, director, year } = movieFields(req.body);

    try {
      const result = await pool.query(
        `UPDATE movies
         SET title = $1, director = $2, release_year = $3
         WHERE id = $4
         RETURNING ${MOVIE_COLUMNS}`,
        [title, director, year, req.movieId],
      );

      if (result.rows.length === 0) return sendMovieNotFound(res);
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /movies/:id -> 200 OK with the updated movie, 400 or 404
// Changes only the columns of the properties that are in the request body.
app.patch(
  "/movies/:id",
  requireValidId,
  requireValidMovie(true),
  async (req, res, next) => {
    const fields = movieFields(req.body);
    const setClauses = [];
    const values = [];

    // Column names come from allowedFields, never from the request body.
    for (const [property, column] of Object.entries(allowedFields)) {
      if (fields[property] !== undefined) {
        values.push(fields[property]);
        setClauses.push(`${column} = $${values.length}`);
      }
    }
    values.push(req.movieId);

    try {
      const result = await pool.query(
        `UPDATE movies
         SET ${setClauses.join(", ")}
         WHERE id = $${values.length}
         RETURNING ${MOVIE_COLUMNS}`,
        values,
      );

      if (result.rows.length === 0) return sendMovieNotFound(res);
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /movies/:id -> 204 No Content (empty body), 400 or 404
app.delete("/movies/:id", requireValidId, async (req, res, next) => {
  try {
    const result = await pool.query(
      `DELETE FROM movies
       WHERE id = $1
       RETURNING id`,
      [req.movieId],
    );

    if (result.rows.length === 0) return sendMovieNotFound(res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

/* ---------- Fallback and error handling (must come after the routes) ---------- */

// No route matched -> JSON 404 instead of Express's default HTML page
function unknownRouteHandler(req, res) {
  res
    .status(404)
    .json(errorBody("ROUTE_NOT_FOUND", "The requested route does not exist"));
}

// Error-handling middleware: four arguments, registered last. express.json()
// sends a broken JSON body here, and every route sends database errors here
// with next(error). The details are logged on the server only; the client
// gets a general 500 message.
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.type === "entity.parse.failed") {
    return res
      .status(400)
      .json(errorBody("INVALID_JSON", "Request body is not valid JSON"));
  }

  console.error(err);
  res
    .status(500)
    .json(
      errorBody("INTERNAL_SERVER_ERROR", "An unexpected server error occurred"),
    );
}

app.use(unknownRouteHandler);
app.use(errorHandler);

/* ---------- Start ---------- */

// Start listening only when run with `node app.js`, so tests can import the app.
if (require.main === module) {
  app.listen(PORT, (error) => {
    if (error) throw error;
    console.log(`Movie API running at http://localhost:${PORT}/movies`);
    console.log(
      `Data storage: PostgreSQL database "${process.env.PGDATABASE}" on ${process.env.PGHOST}:${process.env.PGPORT}`,
    );
    // A new process id after every restart: the data is still the same.
    console.log(
      `Started ${new Date().toLocaleTimeString("en-GB")}, process ${process.pid}`,
    );
  });
}

module.exports = app;
