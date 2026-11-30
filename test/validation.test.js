// Unit tests for the Joi schemas and the validation middleware (Week 5).
// These tests do not need the server or the database: the schemas and the
// middleware functions are called directly with fake req/res objects.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  movieCreateSchema,
  movieUpdateSchema,
  movieQuerySchema,
} from "../validation/movieValidation.js";
import validateMovieId from "../middleware/validateMovieId.js";
import validateMovie from "../middleware/validateMovie.js";

const options = { abortEarly: false, errors: { wrap: { label: false } } };
const messages = (result) => result.error.details.map((d) => d.message);
const maximumYear = new Date().getFullYear() + 5;

// A fake Express response that remembers what the middleware sent.
function fakeResponse() {
  return {
    locals: {},
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

/* ---------- movieCreateSchema (POST and PUT) ---------- */

test("movieCreateSchema accepts a complete movie and trims the text", () => {
  const result = movieCreateSchema.validate(
    { title: "  Arrival ", director: " Denis Villeneuve", year: 2016 },
    options,
  );
  assert.equal(result.error, undefined);
  assert.deepEqual(result.value, {
    title: "Arrival",
    director: "Denis Villeneuve",
    year: 2016,
  });
});

test("movieCreateSchema requires every field", () => {
  const result = movieCreateSchema.validate({}, options);
  assert.deepEqual(messages(result), [
    "title is required",
    "director is required",
    "year is required",
  ]);
});

test("movieCreateSchema checks lengths, types, year limits and unknown fields", () => {
  const result = movieCreateSchema.validate(
    {
      title: "x".repeat(256),
      director: null,
      year: maximumYear + 1,
      genre: "Drama",
    },
    options,
  );
  assert.deepEqual(messages(result), [
    "title length must be less than or equal to 255 characters long",
    "director must be a string",
    `year must be less than or equal to ${maximumYear}`,
    "genre is not allowed",
  ]);
});

test("movieCreateSchema accepts the boundary values", () => {
  for (const year of [1888, maximumYear]) {
    const result = movieCreateSchema.validate(
      { title: "x".repeat(255), director: "y", year },
      options,
    );
    assert.equal(result.error, undefined, `year ${year}`);
  }
});

/* ---------- movieUpdateSchema (PATCH) ---------- */

test("movieUpdateSchema accepts one field", () => {
  const result = movieUpdateSchema.validate({ year: 2000 }, options);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.value, { year: 2000 });
});

test("movieUpdateSchema rejects an empty object and unknown fields", () => {
  assert.deepEqual(messages(movieUpdateSchema.validate({}, options)), [
    "send at least one of title, director or year",
  ]);
  assert.deepEqual(messages(movieUpdateSchema.validate({ id: 3 }, options)), [
    "id is not allowed",
  ]);
});

test("movieUpdateSchema uses the same field rules as POST and PUT", () => {
  const result = movieUpdateSchema.validate(
    { title: "", year: "2000" },
    options,
  );
  assert.deepEqual(messages(result), [
    "title is not allowed to be empty",
    "year must be a number",
  ]);
});

/* ---------- movieQuerySchema (GET /movies) ---------- */

test("movieQuerySchema converts query text and sets the default sortBy", () => {
  const result = movieQuerySchema.validate(
    { director: " Christopher Nolan ", minYear: "2001" },
    options,
  );
  assert.equal(result.error, undefined);
  assert.deepEqual(result.value, {
    director: "Christopher Nolan",
    minYear: 2001,
    sortBy: "id",
  });
});

/* ---------- validateMovieId middleware ---------- */

test("validateMovieId stores a valid id in res.locals and calls next()", () => {
  const res = fakeResponse();
  let nextCalled = false;
  validateMovieId({ params: { id: "42" } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(res.locals.movieId, 42);
});

test("validateMovieId answers 400 and does not call next() for a bad id", () => {
  for (const id of ["abc", "0", "-1", "1.5", "2147483648"]) {
    const res = fakeResponse();
    let nextCalled = false;
    validateMovieId({ params: { id } }, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false, `id ${id}`);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error.code, "INVALID_ID");
  }
});

/* ---------- validateMovie(schema) middleware ---------- */

test("validateMovie replaces req.body with the normalized value", () => {
  const req = { body: { title: "  Arrival  " } };
  const res = fakeResponse();
  let nextCalled = false;
  validateMovie(movieUpdateSchema)(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.deepEqual(req.body, { title: "Arrival" });
});

test("validateMovie collects all errors and answers 400", () => {
  const req = { body: { title: "", rating: 5 } };
  const res = fakeResponse();
  let nextCalled = false;
  validateMovie(movieCreateSchema)(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, {
    error: {
      code: "VALIDATION_ERROR",
      message: "Movie data is invalid",
      details: [
        "title is not allowed to be empty",
        "director is required",
        "year is required",
        "rating is not allowed",
      ],
    },
  });
});
