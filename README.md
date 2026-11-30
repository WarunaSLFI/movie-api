# Movie API

A REST API for managing a movie collection, built with **Node.js**, **Express 5** and **PostgreSQL** for Backend Development (TAMK).

- **Week 1:** first endpoints (`GET`, `POST`), in-memory data, REST Client and Postman tests.
- **Week 2:** complete CRUD (`PUT`, `PATCH`, `DELETE`), input validation with consistent JSON errors, query parameters for filtering and sorting, Morgan request logging, fallback and error-handling middleware, systematic tests.
- **Week 3:** the same API ported to **Python FastAPI** with Pydantic models and Swagger UI, in [`fastapi-movies/`](fastapi-movies/README.md).
- **Week 4:** the in-memory array is replaced with a **PostgreSQL** database. Express connects with `node-postgres` (`pg`), every endpoint runs parameterized SQL, and the data survives restarts of the server.
- **Week 5:** the single `app.js` is split into **Router → Middleware → Controller → Model** modules (ES Modules), and the request bodies are validated with **Joi** schemas before the Controller runs. The public API stays the same.

## Request pipeline

```
HTTP request
  ↓
app.js            express.json(), Morgan, app.use("/movies", movieRouter)
  ↓
Movie Router      routes/movies.js - which functions run for each method and path
  ↓
validateMovieId   middleware - :id must be a positive whole number → res.locals.movieId
  ↓
validateMovie     middleware - runs a Joi schema against req.body (POST, PUT, PATCH)
  ↓
Movie Controller  controllers/movieController.js - status codes, headers, JSON, 404
  ↓
Movie Model       models/movieModel.js - parameterized SQL, returns plain data
  ↓
PostgreSQL
```

A request that fails a middleware check gets `400 Bad Request` at once: the Controller and the SQL never run. `notFoundHandler` and `errorHandler` are registered after all routes.

```js
router.get("/", validateMovieQuery, getMovies);
router.get("/:id", validateMovieId, getMovieById);
router.post("/", validateMovie(movieCreateSchema), addMovie);
router.put(
  "/:id",
  validateMovieId,
  validateMovie(movieCreateSchema),
  replaceMovie,
);
router.patch(
  "/:id",
  validateMovieId,
  validateMovie(movieUpdateSchema),
  updateMovie,
);
router.delete("/:id", validateMovieId, deleteMovie);
```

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

During development, `npm run dev` restarts the server automatically (nodemon) when a source file or `.env` changes.

## Database

```sql
CREATE TABLE movies (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    director VARCHAR(255) NOT NULL,
    release_year INTEGER NOT NULL CHECK (release_year >= 1888)
);
```

A database created in Week 4 has `VARCHAR(200)` columns. Either run `database.sql` again (this resets the data), or widen the columns and keep the rows:

```sql
ALTER TABLE movies
    ALTER COLUMN title TYPE VARCHAR(255),
    ALTER COLUMN director TYPE VARCHAR(255);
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
| `DELETE /movies/:id` | `DELETE FROM movies WHERE id = $1`                                                           |

All SQL is in `models/movieModel.js`. All values from the request are sent as `$1, $2, ...` parameters, never joined into the SQL text. Column names in `PATCH` and `ORDER BY` come only from server-defined allow-lists.

`POST /movies` answers `201 Created` with a `Location` header, for example `Location: /movies/6`.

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

No matches gives `200 OK` with `[]`. An invalid `year`/`minYear` or an unsupported `sortBy` gives `400 INVALID_QUERY` (checked with `movieQuerySchema` in `middleware/validateMovieQuery.js`).

### Validation rules (Joi, `validation/movieValidation.js`)

| Property   | POST and PUT (`movieCreateSchema`)         | PATCH (`movieUpdateSchema`) |
| ---------- | ------------------------------------------ | --------------------------- |
| `title`    | required string, trimmed, 1–255 characters | same rule, optional         |
| `director` | required string, trimmed, 1–255 characters | same rule, optional         |
| `year`     | required integer, 1888 – current year + 5  | same rule, optional         |
| other      | rejected (`"rating is not allowed"`)       | rejected                    |
| `{}`       | rejected (every field is required)         | rejected (at least one)     |

`validateMovie(schema)` validates with `abortEarly: false`, so the client gets every problem at once, and puts the validated, trimmed value back into `req.body`. A year sent as text (`"2016"`) is a wrong data type and is rejected.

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
| `PAYLOAD_TOO_LARGE`     | 413    | The request body is larger than 100 kB     |
| `MOVIE_NOT_FOUND`       | 404    | No movie with that id                      |
| `ROUTE_NOT_FOUND`       | 404    | No such route                              |
| `INTERNAL_SERVER_ERROR` | 500    | A database or other server error           |

Database errors reach the error-handling middleware by themselves: Express 5 forwards a rejected promise of an `async` Controller to `errorHandler`. The details are logged on the server; the client only gets the general 500 message.

## Testing

- **REST Client** (VS Code): open `requests.http` and send the requests of "Final request pipeline" from top to bottom (the Week 5 test table: GET, invalid id, valid and invalid POST, complete and incomplete PUT, PATCH, empty PATCH, DELETE twice). Check the rows in pgAdmin with `SELECT * FROM movies ORDER BY id;`.
- **Postman**: import `postman/movie-api.postman_collection.json` and run it with the Collection Runner (32 requests, 79 checks). The Week 1–4 folders are regression tests; "Week 5 - Joi validation" has the negative validation tests.
- **Automated tests**: `npm test` runs 53 tests with Node's built-in test runner:
  - `test/movies.test.js` (41 tests) calls the real API. It uses a separate database, `backend_course_test` (created automatically), and runs `database.sql` there first, so the data in `backend_course` is never touched.
  - `test/validation.test.js` (12 tests) checks the Joi schemas and the `validateMovieId` and `validateMovie` middleware directly, without a server or database.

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
├── config/
│   └── db.js                 PostgreSQL connection pool, loads .env
├── controllers/
│   └── movieController.js    HTTP: status codes, headers, JSON, 404
├── middleware/
│   ├── validateMovieId.js    :id → positive integer in res.locals.movieId, else 400
│   ├── validateMovie.js      runs a Joi schema against req.body, else 400
│   ├── validateMovieQuery.js runs movieQuerySchema against the query, else 400
│   ├── notFoundHandler.js    JSON 404 for unknown routes
│   ├── errorHandler.js       invalid JSON → 400, too large → 413, other errors → 500
│   └── simpleLogger.js       Week 2 hand-written logger (optional)
├── models/
│   └── movieModel.js         all Movie SQL: findAll, findById, create, replace, update, remove
├── routes/
│   └── movies.js             Movie Router: the API map of /movies
├── validation/
│   └── movieValidation.js    Joi schemas: movieCreateSchema, movieUpdateSchema, movieQuerySchema
├── utils/
│   └── errorBody.js          the shared error JSON shape
├── app.js                    application setup: global middleware, routers, error handlers
├── database.sql              creates and seeds the movies table
├── .env.example              example settings (copy to .env)
├── requests.http             REST Client requests
├── postman/                  Postman collection
├── test/                     automated tests (node:test)
├── eslint.config.js          ESLint rules
├── .prettierrc.json          Prettier settings
└── fastapi-movies/           Week 3: the same API with Python FastAPI
```

The whole project uses ES Modules (`"type": "module"` in `package.json`, `import` / `export`).

## Why the data now survives a restart

Until Week 3 the movies were a JavaScript array in the memory of the Node.js process, so every change was lost when the process stopped. Now the Express process only sends SQL to PostgreSQL, a separate server process that stores the rows on disk. Stopping and starting Express does not touch that data.
