// Movie Model: all Movie-related SQL of the application.
//
// The Model knows PostgreSQL, SQL and the column names of the movies table.
// It uses parameterized SQL ($1, $2, ...) for every value and returns plain
// JavaScript data (objects, arrays, null, true/false). It does not know
// Express: no req, no res and no HTTP status codes.
import pool from "../config/db.js";

// The columns of every movie that is returned. "release_year AS year" keeps
// the JSON property name "year", so the API looks the same as before.
const MOVIE_COLUMNS = "id, title, director, release_year AS year";

// API property -> database column. This fixed allow-list is the only source
// of column names that ever become part of SQL text (used by update()).
const COLUMNS = {
  title: "title",
  director: "director",
  year: "release_year",
};

// sortBy value -> ORDER BY expression. Column names cannot be sent as $1
// parameters, so only these fixed expressions are used. "id" is the
// tie-breaker, so movies with the same year or title keep a stable order.
const SORT_ORDERS = {
  id: "id",
  year: "release_year, id",
  title: "title, id",
};

// All movies, or only the ones that match the filters.
// filters: { director, year, minYear, sortBy } - every property is optional.
export async function findAll(filters = {}) {
  const { director, year, minYear, sortBy = "id" } = filters;

  // The filter values go into the values array and are sent as $1, $2, ...
  // parameters. Only fixed SQL text is joined into the query string.
  const conditions = [];
  const values = [];

  if (director !== undefined) {
    values.push(director);
    conditions.push(`LOWER(director) = LOWER($${values.length})`);
  }
  if (year !== undefined) {
    values.push(year);
    conditions.push(`release_year = $${values.length}`);
  }
  if (minYear !== undefined) {
    values.push(minYear);
    conditions.push(`release_year >= $${values.length}`);
  }

  const where =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const orderBy = SORT_ORDERS[sortBy] ?? SORT_ORDERS.id;

  const result = await pool.query(
    `SELECT ${MOVIE_COLUMNS}
     FROM movies
     ${where}
     ORDER BY ${orderBy}`,
    values,
  );
  return result.rows;
}

// One movie, or null if there is no movie with this id.
export async function findById(id) {
  const result = await pool.query(
    `SELECT ${MOVIE_COLUMNS}
     FROM movies
     WHERE id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

// Inserts a new movie and returns it. PostgreSQL generates the id
// (GENERATED ALWAYS AS IDENTITY).
export async function create(movie) {
  const { title, director, year } = movie;
  const result = await pool.query(
    `INSERT INTO movies (title, director, release_year)
     VALUES ($1, $2, $3)
     RETURNING ${MOVIE_COLUMNS}`,
    [title, director, year],
  );
  return result.rows[0];
}

// Replaces every editable column of a movie (PUT). Returns the replaced
// movie, or null if there is no movie with this id.
export async function replace(id, movie) {
  const { title, director, year } = movie;
  const result = await pool.query(
    `UPDATE movies
     SET title = $1, director = $2, release_year = $3
     WHERE id = $4
     RETURNING ${MOVIE_COLUMNS}`,
    [title, director, year, id],
  );
  return result.rows[0] ?? null;
}

// Changes only the columns of the properties in updates (PATCH). Returns the
// updated movie, or null if there is no movie with this id.
export async function update(id, updates) {
  const setClauses = [];
  const values = [];

  // Column names come from COLUMNS, never from the request.
  for (const [property, column] of Object.entries(COLUMNS)) {
    if (updates[property] !== undefined) {
      values.push(updates[property]);
      setClauses.push(`${column} = $${values.length}`);
    }
  }

  // Nothing to change: return the movie as it is (validation normally
  // stops an empty update before it reaches the Model).
  if (setClauses.length === 0) return findById(id);

  values.push(id);
  const result = await pool.query(
    `UPDATE movies
     SET ${setClauses.join(", ")}
     WHERE id = $${values.length}
     RETURNING ${MOVIE_COLUMNS}`,
    values,
  );
  return result.rows[0] ?? null;
}

// Deletes a movie. Returns true if a row was deleted, false if there was no
// movie with this id.
export async function remove(id) {
  const result = await pool.query(
    `DELETE FROM movies
     WHERE id = $1`,
    [id],
  );
  return result.rowCount > 0;
}
