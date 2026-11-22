# Movie API

A REST API for managing a movie collection, built with **Node.js**, **Express 5** and **PostgreSQL** for Backend Development (TAMK).

- **Week 1:** first endpoints (`GET`, `POST`), in-memory data, REST Client and Postman tests.
- **Week 2:** complete CRUD (`PUT`, `PATCH`, `DELETE`), input validation with consistent JSON errors, query parameters for filtering and sorting, Morgan request logging, fallback and error-handling middleware, systematic tests.
- **Week 3:** the same API ported to **Python FastAPI** with Pydantic models and Swagger UI, in [`fastapi-movies/`](fastapi-movies/README.md).
- **Week 4:** the in-memory array is replaced with a **PostgreSQL** database. Express connects with `node-postgres` (`pg`), every endpoint runs parameterized SQL, and the data survives restarts of the server.

## Requirements

- Node.js 20 or newer
- PostgreSQL (local, port 5432) and pgAdmin 4

## Set up the database

1. In pgAdmin, create a database called `backend_course`.
2. Open the Query Tool for `backend_course` and run [`database.sql`](database.sql). It creates the `movies` table and inserts five movies. Run it again at any time to get back to the starting data.

## Configure and run

Copy `.env.example` to `.env` and write your own PostgreSQL password in it:

```
PORT=3001
PGHOST=localhost
PGPORT=5432
PGDATABASE=backend_course
PGUSER=postgres
PGPASSWORD=your_postgres_password
```

`.env` is in `.gitignore`, so the password never goes to Git.

```bash
npm install
npm start
```

The API runs at <http://localhost:3001/movies>. `GET /health/database` checks that SQL can be run.

During development, `npm run dev` restarts the server automatically (nodemon) when `app.js`, `db.js` or `.env` changes.

## Database

```sql
CREATE TABLE movies (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    director VARCHAR(200) NOT NULL,
    release_year INTEGER NOT NULL CHECK (release_year >= 1888)
);
```

PostgreSQL creates the `id`. The column is called `release_year`, but the API keeps the JSON property name `year` with `release_year AS year` in every query:

```json
{ "id": 1, "title": "Inception", "director": "Christopher Nolan", "year": 2010 }
```

The client sends `title`, `director` and `year`.

## Endpoints

| Method | Path               | What it does                  | Success          | Errors    |
| ------ | ------------------ | ----------------------------- | ---------------- | --------- |
| GET    | `/health/database` | Check the database connection | `200 OK`         | 500       |
| GET    | `/movies`          | List movies (filter and sort) | `200 OK`         | 400       |
| GET    | `/movies/:id`      | Get one movie                 | `200 OK`         | 400 · 404 |
| POST   | `/movies`          | Create a movie                | `201 Created`    | 400       |
| PUT    | `/movies/:id`      | Replace a whole movie         | `200 OK`         | 400 · 404 |
| PATCH  | `/movies/:id`      | Change some properties        | `200 OK`         | 400 · 404 |
| DELETE | `/movies/:id`      | Delete a movie                | `204 No Content` | 400 · 404 |

An `:id` that is not a positive whole number gives `400 INVALID_ID` before any SQL is run.

### SQL used by each endpoint

| Endpoint             | SQL                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `GET /movies`        | `SELECT ... FROM movies [WHERE ...] ORDER BY ...`                                            |
| `GET /movies/:id`    | `SELECT ... FROM movies WHERE id = $1`                                                       |
| `POST /movies`       | `INSERT INTO movies (...) VALUES ($1, $2, $3) RETURNING ...`                                 |
| `PUT /movies/:id`    | `UPDATE movies SET title = $1, director = $2, release_year = $3 WHERE id = $4 RETURNING ...` |
| `PATCH /movies/:id`  | `UPDATE movies SET <only the sent columns> WHERE id = $n RETURNING ...`                      |
| `DELETE /movies/:id` | `DELETE FROM movies WHERE id = $1 RETURNING id`                                              |

All values from the request are sent as `$1, $2, ...` parameters, never joined into the SQL text. Column names in `PATCH` and `ORDER BY` come only from server-defined allow-lists.

### PUT and PATCH

- `PUT` replaces the movie. `title`, `director` and `year` are all required; only the `id` is kept.
- `PATCH` changes only the properties in the request body. An empty body gives `400`.

### Query parameters for `GET /movies`

| Parameter  | Example                       | Effect                                          |
| ---------- | ----------------------------- | ----------------------------------------------- |
| `director` | `?director=christopher nolan` | Only movies by this director (case-insensitive) |
| `year`     | `?year=2019`                  | Only movies released in this year               |
| `minYear`  | `?minYear=2001`               | Only movies from this year onwards              |
| `sortBy`   | `?sortBy=year`                | `id` (default), `year` or `title`               |
| combined   | `?minYear=2001&sortBy=year`   | All filters apply, then the sort                |

No matches gives `200 OK` with `[]`. An invalid `year`/`minYear` or an unsupported `sortBy` gives `400 INVALID_QUERY`.

### Validation rules

| Property   | Rule                                                |
| ---------- | --------------------------------------------------- |
| `title`    | A non-empty string, at most 200 characters          |
| `director` | A non-empty string, at most 200 characters          |
| `year`     | An integer between 1888 and the current year plus 5 |

Properties that are not part of the movie (for example an `id` in the body) are ignored.

### Error responses

Every error has the same JSON shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Movie data is invalid",
    "details": ["director is required", "year is required"]
  }
}
```

| Code                    | Status | When                                       |
| ----------------------- | ------ | ------------------------------------------ |
| `VALIDATION_ERROR`      | 400    | Movie data in the body is invalid          |
| `INVALID_QUERY`         | 400    | A query parameter is invalid               |
| `INVALID_ID`            | 400    | The id in the URL is not a positive number |
| `INVALID_JSON`          | 400    | The request body is not valid JSON         |
| `MOVIE_NOT_FOUND`       | 404    | No movie with that id                      |
| `ROUTE_NOT_FOUND`       | 404    | No such route                              |
| `INTERNAL_SERVER_ERROR` | 500    | A database or other server error           |

Database errors are passed to the error-handling middleware with `next(error)`. The details are logged on the server; the client only gets the general 500 message.

## Testing

- **REST Client** (VS Code): open `requests.http` and click _Send Request_ above any request. Send "Create a valid movie" before the two DELETE requests. Check the rows in pgAdmin with `SELECT * FROM movies ORDER BY id;`.
- **Postman**: import `postman/movie-api.postman_collection.json` and run it with the Collection Runner (24 requests, 55 checks).
- **Automated tests**: `npm test` runs 32 tests with Node's built-in test runner. They use a separate database, `backend_course_test` (created automatically), and run `database.sql` there first, so the data in `backend_course` is never touched.

## Scripts

| Script                 | What it does                            |
| ---------------------- | --------------------------------------- |
| `npm start`            | Start the server on port 3001           |
| `npm run dev`          | Start with nodemon (auto restart)       |
| `npm test`             | Run the automated API tests             |
| `npm run lint`         | Check the code with ESLint              |
| `npm run format`       | Format the code with Prettier           |
| `npm run format:check` | Check formatting without changing files |

## Project structure

```
movie-api/
├── app.js               Express app: validation, middleware, SQL routes, error handling
├── db.js                PostgreSQL connection pool (node-postgres)
├── database.sql         Creates and seeds the movies table
├── .env.example         Example settings (copy to .env)
├── requests.http        REST Client requests
├── postman/             Postman collection
├── test/                Automated tests (node:test)
├── eslint.config.js     ESLint rules
├── .prettierrc.json     Prettier settings
└── fastapi-movies/      Week 3: the same API with Python FastAPI
```

## Why the data now survives a restart

Until Week 3 the movies were a JavaScript array in the memory of the Node.js process, so every change was lost when the process stopped. Now the Express process only sends SQL to PostgreSQL, a separate server process that stores the rows on disk. Stopping and starting Express does not touch that data.
