# Movie API with FastAPI (Week 3)

The Movie REST API from Weeks 1–2 (Node.js and Express, see [`../app.js`](../app.js)) ported to **Python** and **FastAPI**. It has the same movies, the same endpoints and the same query parameters. The data is still stored **in memory** (a Python list).

## Set up and run

Requires Python 3.10 or newer (tested with Python 3.15).

```bash
cd fastapi-movies
python3 -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn main:app --reload
```

| Address                              | What you get                        |
| ------------------------------------ | ----------------------------------- |
| <http://127.0.0.1:8000>              | `{"message": "Hello from FastAPI"}` |
| <http://127.0.0.1:8000/docs>         | Swagger UI (interactive API docs)   |
| <http://127.0.0.1:8000/movies>       | The movie list                      |
| <http://127.0.0.1:8000/openapi.json> | The generated OpenAPI description   |

## Movie data

```json
{ "id": 1, "title": "Inception", "year": 2010, "genre": "Sci-Fi" }
```

The server creates the `id`. The client sends `title`, `year` and `genre`.

## Endpoints

| Method | Path                 | What it does                  | Success          | Errors    |
| ------ | -------------------- | ----------------------------- | ---------------- | --------- |
| GET    | `/movies`            | List movies (filter and sort) | `200 OK`         | 422       |
| GET    | `/movies/{movie_id}` | Get one movie                 | `200 OK`         | 404 · 422 |
| POST   | `/movies`            | Create a movie                | `201 Created`    | 422       |
| PUT    | `/movies/{movie_id}` | Replace a whole movie         | `200 OK`         | 404 · 422 |
| PATCH  | `/movies/{movie_id}` | Change some fields            | `200 OK`         | 404 · 422 |
| DELETE | `/movies/{movie_id}` | Delete a movie                | `204 No Content` | 404 · 422 |

### Query parameters for `GET /movies`

| Parameter | Example                                | Effect                                            |
| --------- | -------------------------------------- | ------------------------------------------------- |
| `genre`   | `?genre=Sci-Fi`                        | Only movies of this genre (case-insensitive)      |
| `minYear` | `?minYear=2000`                        | Only movies from this year onwards                |
| `sort`    | `?sort=year`                           | `year` = oldest to newest, `title` = alphabetical |
| combined  | `?genre=Sci-Fi&minYear=2000&sort=year` | All filters apply, then the sort                  |

In Python the parameter is called `min_year`. `Query(alias="minYear")` keeps the name that the Express version uses, so the client does not see a difference.

## Pydantic models

| Model         | Used for                     | Fields                                 |
| ------------- | ---------------------------- | -------------------------------------- |
| `MovieCreate` | `POST` and `PUT` body        | `title`, `year`, `genre`: all required |
| `MovieUpdate` | `PATCH` body                 | `title`, `year`, `genre`: all optional |
| `Movie`       | Responses (`response_model`) | `id`, `title`, `year`, `genre`         |

Validation rules (the same as in the Express version):

| Field   | Rule                                                                 |
| ------- | -------------------------------------------------------------------- |
| `title` | A non-empty string (spaces around the text are removed)              |
| `year`  | A JSON integer (`strict=True`) between 1888 and the current year + 5 |
| `genre` | A non-empty string (spaces around the text are removed)              |

`PATCH` updates only the fields that were sent (`model_dump(exclude_unset=True)`). An empty body `{}` or a `null` value is rejected. Unknown fields, for example an `id` in the body, are ignored.

## Error responses

FastAPI creates the error responses itself:

| Situation                                      | Status | Body                                                 |
| ---------------------------------------------- | ------ | ---------------------------------------------------- |
| No movie with that id (`HTTPException`)        | 404    | `{"detail": "Movie not found"}`                      |
| Invalid body, path or query value, broken JSON | 422    | `{"detail": [{"type", "loc", "msg", "input"}, ...]}` |
| No such route                                  | 404    | `{"detail": "Not Found"}`                            |

Example: `POST /movies` with `"year": "not a year"`:

```json
{
  "detail": [
    {
      "type": "int_type",
      "loc": ["body", "year"],
      "msg": "Input should be a valid integer",
      "input": "not a year"
    }
  ]
}
```

## Tests

```bash
python -m pip install -r requirements-dev.txt
python -m pytest
```

`test_main.py` has 31 tests that use FastAPI's `TestClient` (no running server is needed). Manual tests were done in Swagger UI at `/docs`.

## Express vs FastAPI

| Concept           | Express (`app.js`)                   | FastAPI (`main.py`)                            |
| ----------------- | ------------------------------------ | ---------------------------------------------- |
| Route             | `app.get("/movies/:id", handler)`    | `@app.get("/movies/{movie_id}")` decorator     |
| Path parameter    | `req.params.id` (a string)           | `movie_id: int` (converted and checked)        |
| Query parameter   | `req.query.minYear` (a string)       | `min_year: int \| None = None`                 |
| Request body      | `express.json()` + `req.body`        | Pydantic model parameter (`data: MovieCreate`) |
| Validation        | Hand-written `validateMovie()`       | Pydantic `Field(...)` rules                    |
| Validation error  | `400` with my own error format       | `422` with FastAPI's error format              |
| Not found         | `return res.status(404).json(...)`   | `raise HTTPException(404, ...)`                |
| Status code       | `res.status(201).json(movie)`        | `status_code=201` in the decorator             |
| JSON response     | `res.json(movie)`                    | `return movie`                                 |
| API documentation | Written by hand (README)             | Generated: `/docs` and `/openapi.json`         |
| Server            | `app.listen(3000)`                   | Uvicorn (`uvicorn main:app --reload`)          |
| Auto restart      | nodemon                              | `--reload`                                     |
| Packages          | npm, `package.json`, `node_modules/` | pip, `requirements.txt`, `.venv/`              |

## Project structure

```
fastapi-movies/
├── main.py                 FastAPI app: data, Pydantic models, routes
├── test_main.py            Automated tests (pytest + TestClient)
├── requirements.txt        fastapi, uvicorn[standard]
├── requirements-dev.txt    + pytest, httpx
├── pytest.ini              pytest settings
└── .venv/                  Virtual environment (not in Git)
```
