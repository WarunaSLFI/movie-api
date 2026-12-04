# Movie API

A REST API for managing a movie collection, built with **Node.js**, **Express 5** and **PostgreSQL** for Backend Development (TAMK). Users register and log in, passwords are stored as **bcrypt** hashes, and write operations need a **JWT**.

- **Week 1:** first endpoints (`GET`, `POST`), in-memory data, REST Client and Postman tests.
- **Week 2:** complete CRUD (`PUT`, `PATCH`, `DELETE`), input validation with consistent JSON errors, query parameters for filtering and sorting, Morgan request logging, fallback and error-handling middleware, systematic tests.
- **Week 3:** the same API ported to **Python FastAPI** with Pydantic models and Swagger UI, in [`fastapi-movies/`](fastapi-movies/README.md).
- **Week 4:** the in-memory array is replaced with a **PostgreSQL** database. Express connects with `node-postgres` (`pg`), every endpoint runs parameterized SQL, and the data survives restarts of the server.
- **Week 5:** the single `app.js` is split into **Router → Middleware → Controller → Model** modules (ES Modules), and the request bodies are validated with **Joi** schemas before the Controller runs. The public API stays the same.
- **Week 6:** authentication and authorization. A `users` table in PostgreSQL, `POST /auth/register` (bcrypt password hash), `POST /auth/login` (returns a JWT), `authenticate` middleware that verifies the Bearer token, and `authorize("admin")` for role-based access: `GET` is public, `POST`/`PUT`/`PATCH` need a logged-in user and `DELETE` needs an admin.

## Authentication flow

```
Register   POST /auth/register  { email, password }
             → Joi validation → bcrypt.hash(password, 10) → INSERT INTO users (role 'user')
             ← 201 { id, email, role, createdAt }            (never the password or the hash)

Login      POST /auth/login     { email, password }
             → SELECT user by email → bcrypt.compare(password, password_hash)
             → jwt.sign({ id, email, role }, JWT_SECRET, { expiresIn: "1h" })
             ← 200 { token }                                  (wrong email or password → 401)

Request    POST /movies         Authorization: Bearer <token>
             → authenticate   verify signature + expiry → req.user = { id, email, role }   (else 401)
             → authorize      only for DELETE: req.user.role must be "admin"              (else 403)
             → validation     Joi / id checks                                              (else 400)
             → Controller → Model → PostgreSQL
```

| Operation                        | Access         | Without token | User token | Admin token |
| -------------------------------- | -------------- | ------------- | ---------- | ----------- |
| `GET /movies`, `GET /movies/:id` | public         | 200           | 200        | 200         |
| `POST /movies`                   | logged-in user | 401           | 201        | 201         |
| `PUT /movies/:id`, `PATCH ...`   | logged-in user | 401           | 200        | 200         |
| `DELETE /movies/:id`             | admin only     | 401           | 403        | 204         |
| `POST /auth/register`, `/login`  | public         | 201 / 200     | –          | –           |
| `GET /auth/me`                   | logged-in user | 401           | 200        | 200         |

- **401 Unauthorized** – authentication failed: the token is missing, invalid (wrong signature, changed payload, `alg: none`) or expired. The response has the header `WWW-Authenticate: Bearer realm="movie-api"`.
- **403 Forbidden** – the token is valid, but the user's role may not do this (a `user` tries to `DELETE`).

The JWT payload is `{ id, email, role }` plus `iat` and `exp`. A JWT is signed, not encrypted, so it holds no password, hash or secret. The role is copied into the token at login: after a role change in PostgreSQL the user must log in again to get a token with the new role.

## Request pipeline

```
HTTP request
  ↓
app.js            express.json(), Morgan, app.use("/auth", authRouter), app.use("/movies", movieRouter)
  ↓
Movie Router      routes/movies.js - which functions run for each method and path
  ↓
authenticate      middleware - verifies the Bearer JWT → req.user (POST, PUT, PATCH, DELETE), else 401
  ↓
authorize         middleware - authorize("admin"): req.user.role must be allowed (DELETE), else 403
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

A request that fails a middleware check gets its error at once (401, 403 or 400): the Controller and the SQL never run. `notFoundHandler` and `errorHandler` are registered after all routes.

```js
router.get("/", validateMovieQuery, getMovies);
router.get("/:id", validateMovieId, getMovieById);
router.post("/", authenticate, validateMovie(movieCreateSchema), addMovie);
router.put(
  "/:id",
  authenticate,
  validateMovieId,
  validateMovie(movieCreateSchema),
  replaceMovie,
);
router.patch(
  "/:id",
  authenticate,
  validateMovieId,
  validateMovie(movieUpdateSchema),
  updateMovie,
);
router.delete(
  "/:id",
  authenticate,
  authorize("admin"),
  validateMovieId,
  deleteMovie,
);
```

## Requirements

- Node.js 22.13 or newer in the 22.x line, or Node.js 24 or newer (npm test uses a glob pattern and `--test-concurrency`, and ESLint 10 needs these versions)
- PostgreSQL (local, port 5432) and pgAdmin 4

## Set up the database

1. In pgAdmin, create a database called `backend_course`.
2. Open the Query Tool for `backend_course` and run [`database.sql`](database.sql). It creates the `movies` table with five movies and the `users` table. Run it again at any time to get back to the starting movies; the users are kept (`CREATE TABLE IF NOT EXISTS`).

## Configure and run

Copy `.env.example` to `.env` and write your own PostgreSQL password and JWT secret in it:

```
PORT=3001
PGHOST=localhost
PGPORT=5432
PGDATABASE=backend_course
PGUSER=postgres
PGPASSWORD=your_postgres_password
JWT_SECRET=a-long-random-value
JWT_EXPIRES_IN=1h
```

Create a random secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. The server does not start without `JWT_SECRET`. `.env` is in `.gitignore`, so the password and the secret never go to Git; restart the server after changing it.

```bash
npm install
npm start
```

The API runs at <http://localhost:3001/movies>. `GET /health/database` checks that SQL can be run.

During development, `npm run dev` restarts the server automatically (nodemon) when a source file or `.env` changes.

## Make an admin

There is no admin interface, so one test user is made an admin in PostgreSQL:

1. With the server running, register `admin@example.com` once: send "Register the admin account" in `requests.http` (or `POST /auth/register` with the email `admin@example.com` and the password `adminSecret123`).
2. In the pgAdmin Query Tool of `backend_course`, run

   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
   SELECT id, email, role FROM users;
   ```

3. Log in again as `admin@example.com`: a token from before the change still has the old role.

## Database

```sql
CREATE TABLE IF NOT EXISTS users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT users_role_check
        CHECK (role IN ('user', 'admin'))
);
```

`email` is unique (stored in lowercase, so `Joe@Example.com` and `joe@example.com` are the same user). `password_hash` holds a bcrypt hash such as `$2b$10$…` (60 characters), never the password. New users get the role `user`; only `user` and `admin` are allowed.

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

| Method | Path               | Access | What it does                  | Success          | Errors                |
| ------ | ------------------ | ------ | ----------------------------- | ---------------- | --------------------- |
| POST   | `/auth/register`   | public | Register a user               | `201 Created`    | 400 · 409             |
| POST   | `/auth/login`      | public | Log in, get a JWT             | `200 OK`         | 400 · 401             |
| GET    | `/auth/me`         | user   | The logged-in user            | `200 OK`         | 401 · 404             |
| GET    | `/health/database` | public | Check the database connection | `200 OK`         | 500                   |
| GET    | `/movies`          | public | List movies (filter and sort) | `200 OK`         | 400                   |
| GET    | `/movies/:id`      | public | Get one movie                 | `200 OK`         | 400 · 404             |
| POST   | `/movies`          | user   | Create a movie                | `201 Created`    | 400 · 401             |
| PUT    | `/movies/:id`      | user   | Replace a whole movie         | `200 OK`         | 400 · 401 · 404       |
| PATCH  | `/movies/:id`      | user   | Change some properties        | `200 OK`         | 400 · 401 · 404       |
| DELETE | `/movies/:id`      | admin  | Delete a movie                | `204 No Content` | 400 · 401 · 403 · 404 |

"user" means any logged-in user (role `user` or `admin`), with the header `Authorization: Bearer <token>`.

### Registration and login

- `POST /auth/register` with `{ "email": "joe@example.com", "password": "mySecret123" }`: the email must be valid (it is trimmed and lowercased), the password at least 8 characters and at most 72 bytes (bcrypt uses at most 72 bytes). Unknown fields such as `"role"` are rejected, so nobody can register as an admin. An email that is already registered gives `409 EMAIL_ALREADY_REGISTERED`. The answer is the new user without the password or the hash.
- `POST /auth/login` with the same fields answers `{ "token": "eyJhbGciOiJIUzI1NiIs..." }`. An unknown email and a wrong password give the same `401 INVALID_CREDENTIALS` "Invalid email or password", so the API does not tell which emails exist. For an unknown email bcrypt still compares against a dummy hash, so the response time does not tell it either.
- The token is signed with HS256 and `JWT_SECRET` and is valid for `JWT_EXPIRES_IN` (1 hour). `authenticate` accepts only HS256, so a token with `"alg": "none"` is rejected.

An `:id` that is not a positive whole number gives `400 INVALID_ID` before any SQL is run.

### SQL used by each endpoint

| Endpoint              | SQL                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /movies`         | `SELECT ... FROM movies [WHERE ...] ORDER BY ...`                                                                  |
| `GET /movies/:id`     | `SELECT ... FROM movies WHERE id = $1`                                                                             |
| `POST /movies`        | `INSERT INTO movies (...) VALUES ($1, $2, $3) RETURNING ...`                                                       |
| `PUT /movies/:id`     | `UPDATE movies SET title = $1, director = $2, release_year = $3 WHERE id = $4 RETURNING ...`                       |
| `PATCH /movies/:id`   | `UPDATE movies SET <only the sent columns> WHERE id = $n RETURNING ...`                                            |
| `DELETE /movies/:id`  | `DELETE FROM movies WHERE id = $1`                                                                                 |
| `POST /auth/register` | `SELECT ... FROM users WHERE email = $1`, `INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING ...` |
| `POST /auth/login`    | `SELECT id, email, password_hash, role FROM users WHERE email = $1`                                                |
| `GET /auth/me`        | `SELECT id, email, role, created_at FROM users WHERE id = $1`                                                      |

The Movie SQL is in `models/movieModel.js` and the User SQL in `models/userModel.js`. All values from the request are sent as `$1, $2, ...` parameters, never joined into the SQL text. Column names in `PATCH` and `ORDER BY` come only from server-defined allow-lists.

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

| Code                       | Status | When                                       |
| -------------------------- | ------ | ------------------------------------------ |
| `VALIDATION_ERROR`         | 400    | Movie, user or login data is invalid       |
| `INVALID_QUERY`            | 400    | A query parameter is invalid               |
| `INVALID_ID`               | 400    | The id in the URL is not a positive number |
| `INVALID_JSON`             | 400    | The request body is not valid JSON         |
| `PAYLOAD_TOO_LARGE`        | 413    | The request body is larger than 100 kB     |
| `UNSUPPORTED_MEDIA_TYPE`   | 415    | Unknown body charset or Content-Encoding   |
| `AUTH_REQUIRED`            | 401    | No `Authorization: Bearer <token>` header  |
| `INVALID_TOKEN`            | 401    | Wrong signature, changed or broken token   |
| `TOKEN_EXPIRED`            | 401    | The token is older than `JWT_EXPIRES_IN`   |
| `INVALID_CREDENTIALS`      | 401    | Login with a wrong email or password       |
| `FORBIDDEN`                | 403    | Valid token, but the role is not allowed   |
| `EMAIL_ALREADY_REGISTERED` | 409    | Registration with a taken email            |
| `MOVIE_NOT_FOUND`          | 404    | No movie with that id                      |
| `ROUTE_NOT_FOUND`          | 404    | No such route                              |
| `INTERNAL_SERVER_ERROR`    | 500    | A database or other server error           |

Database errors reach the error-handling middleware by themselves: Express 5 forwards a rejected promise of an `async` Controller to `errorHandler`. The details are logged on the server; the client only gets the general 500 message.

## Testing

- **REST Client** (VS Code): open `requests.http`. The Week 6 sections come first: register, register again, login (`# @name login` and `@token = {{login.response.body.$.token}}`), wrong password, unknown user, admin login, then the public, protected and admin-only requests. The older requests send `Authorization: Bearer {{token}}` (or `{{adminToken}}` for `DELETE`). Check the users in pgAdmin with `SELECT * FROM users;`.
- **Postman**: start the server and make the admin first (see [Make an admin](#make-an-admin)), then import `postman/movie-api.postman_collection.json` and run it with the Collection Runner (48 requests). "Week 6 - Registration and login" saves `{{userToken}}` and `{{adminToken}}`; the other folders send them with **Authorization → Bearer Token**. The Week 1–5 folders are regression tests.
- **Automated tests**: `npm test` runs 82 tests with Node's built-in test runner, one test file at a time (they share the test database):
  - `test/auth.test.js` (28 tests) – the Week 6 test table: registration, bcrypt hash in PostgreSQL, duplicate email, login, wrong password, unknown user, a password longer than bcrypt's 72 bytes, public route, protected route without/with token, invalid and expired tokens, `403` for a user on `DELETE`, `204` for an admin, a role change that needs a new login, and `GET /auth/me`.
  - `test/movies.test.js` (42 tests) calls the real Movie API with a user and an admin token.
  - `test/validation.test.js` (12 tests) checks the Joi schemas and the `validateMovieId` and `validateMovie` middleware directly, without a server or database.
  - `test/helpers.js` is the shared setup: it uses a separate database, `backend_course_test` (created automatically), and runs `database.sql` there first, so the data in `backend_course` is never touched.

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
│   ├── env.js                loads .env
│   ├── db.js                 PostgreSQL connection pool
│   └── jwt.js                JWT_SECRET, JWT_EXPIRES_IN, HS256 (from .env)
├── controllers/
│   ├── movieController.js    HTTP: status codes, headers, JSON, 404
│   └── authController.js     register (bcrypt.hash), login (bcrypt.compare, jwt.sign), me
├── middleware/
│   ├── authenticate.js       Bearer token → jwt.verify → req.user, else 401
│   ├── authorize.js          authorize("admin"): role check, else 403
│   ├── validateBody.js       runs a Joi schema against req.body, else 400
│   ├── validateMovieId.js    :id → positive integer in res.locals.movieId, else 400
│   ├── validateMovie.js      validateBody for the Movie schemas
│   ├── validateMovieQuery.js runs movieQuerySchema against the query, else 400
│   ├── notFoundHandler.js    JSON 404 for unknown routes
│   ├── errorHandler.js       invalid JSON → 400, too large → 413, other errors → 500
│   └── simpleLogger.js       Week 2 hand-written logger (optional)
├── models/
│   ├── movieModel.js         all Movie SQL: findAll, findById, create, replace, update, remove
│   └── userModel.js          all User SQL: findByEmail, findById, create
├── routes/
│   ├── movies.js             Movie Router: the API map of /movies
│   └── auth.js               Auth Router: /auth/register, /auth/login, /auth/me
├── validation/
│   ├── movieValidation.js    Joi schemas: movieCreateSchema, movieUpdateSchema, movieQuerySchema
│   └── authValidation.js     Joi schemas: registerSchema, loginSchema
├── utils/
│   └── errorBody.js          the shared error JSON shape
├── app.js                    application setup: global middleware, routers, error handlers
├── database.sql              creates and seeds the movies table, creates the users table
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
