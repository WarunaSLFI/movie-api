"""Movie API with Python and FastAPI (Backend Development, Week 3).

The Express Movie API from Weeks 1-2 (../app.js) ported to FastAPI.
The movies still live in the memory of the running process (a Python list),
so every change is lost when the server stops.

Run:      uvicorn main:app --reload
Swagger:  http://127.0.0.1:8000/docs
"""

from datetime import date
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, model_validator

app = FastAPI(
    title="Movie API",
    description="The Movie REST API from Weeks 1-2 (Node.js and Express) "
    "ported to Python FastAPI. The movies are stored in memory.",
    version="3.0.0",
)

FIRST_FILM_YEAR = 1888  # Roundhay Garden Scene, the oldest surviving film
MAX_YEAR = date.today().year + 5

# The same starting data as in the Express version
movies = [
    {"id": 1, "title": "Inception", "year": 2010, "genre": "Sci-Fi"},
    {"id": 2, "title": "The Matrix", "year": 1999, "genre": "Sci-Fi"},
    {"id": 3, "title": "Parasite", "year": 2019, "genre": "Thriller"},
    {"id": 4, "title": "Interstellar", "year": 2014, "genre": "Sci-Fi"},
    {"id": 5, "title": "Spirited Away", "year": 2001, "genre": "Animation"},
]

# Id for the next new movie. A counter instead of len(movies) + 1, so the id
# of a deleted movie is never given to another movie.
next_id = max(movie["id"] for movie in movies) + 1


# ---------- Pydantic models ----------


class MovieCreate(BaseModel):
    """The data the client sends with POST and PUT. Every field is required."""

    # Removes spaces around strings: "  " becomes "" and fails min_length=1,
    # like the trim() checks in the Express version.
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, examples=["Arrival"])
    # strict=True: only a JSON number is accepted. Without it Pydantic would
    # convert the text "2016" to 2016, which the Express version rejects.
    year: int = Field(
        strict=True, ge=FIRST_FILM_YEAR, le=MAX_YEAR, examples=[2016]
    )
    genre: str = Field(min_length=1, examples=["Sci-Fi"])


class MovieUpdate(BaseModel):
    """The data the client sends with PATCH. Every field is optional."""

    model_config = ConfigDict(str_strip_whitespace=True)

    title: str | None = Field(default=None, min_length=1)
    year: int | None = Field(
        default=None, strict=True, ge=FIRST_FILM_YEAR, le=MAX_YEAR
    )
    genre: str | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def check_sent_fields(self):
        # model_fields_set holds the fields that the client actually sent.
        # {} would change nothing, and {"genre": null} would delete the genre.
        if not self.model_fields_set:
            raise ValueError("send at least one of title, year or genre")
        for name in self.model_fields_set:
            if getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class Movie(BaseModel):
    """A stored movie: the id comes from the server, the rest from the client."""

    id: int
    title: str
    year: int
    genre: str


# ---------- Helpers ----------

# Documents the 404 response in Swagger UI (OpenAPI)
NOT_FOUND = {404: {"description": "Movie not found"}}


def find_movie(movie_id: int) -> dict:
    """Returns the stored movie, or stops the request with 404 Not Found."""
    for movie in movies:
        if movie["id"] == movie_id:
            return movie
    raise HTTPException(status_code=404, detail="Movie not found")


# ---------- Routes ----------


@app.get("/")
def root():
    return {"message": "Hello from FastAPI"}


@app.get("/movies", response_model=list[Movie], tags=["movies"])
def get_movies(
    genre: Annotated[str | None, Query(min_length=1)] = None,
    # alias: the client still writes ?minYear=2000 as in the Express version
    min_year: Annotated[int | None, Query(alias="minYear")] = None,
    sort: Literal["year", "title"] | None = None,
):
    """List the movies. Every query parameter is optional and they can be
    combined: genre (case-insensitive), minYear and sort (year | title)."""
    result = movies

    if genre is not None:
        wanted = genre.strip().casefold()
        result = [movie for movie in result if movie["genre"].casefold() == wanted]
    if min_year is not None:
        result = [movie for movie in result if movie["year"] >= min_year]

    # sorted() returns a new list, so the stored movies keep their order.
    if sort == "year":
        result = sorted(result, key=lambda movie: movie["year"])
    elif sort == "title":
        result = sorted(result, key=lambda movie: movie["title"].casefold())

    return result  # an empty list is still 200 OK


@app.get(
    "/movies/{movie_id}", response_model=Movie, responses=NOT_FOUND, tags=["movies"]
)
def get_movie(movie_id: int):
    """Get one movie by its id."""
    return find_movie(movie_id)


@app.post(
    "/movies",
    response_model=Movie,
    status_code=status.HTTP_201_CREATED,
    tags=["movies"],
)
def create_movie(data: MovieCreate):
    """Create a movie. The server creates the id."""
    global next_id
    movie = {"id": next_id, **data.model_dump()}
    next_id += 1
    movies.append(movie)
    return movie


@app.put(
    "/movies/{movie_id}", response_model=Movie, responses=NOT_FOUND, tags=["movies"]
)
def replace_movie(movie_id: int, data: MovieCreate):
    """Replace a whole movie. Title, year and genre are required; the id is kept."""
    movie = find_movie(movie_id)
    replacement = {"id": movie["id"], **data.model_dump()}
    movies[movies.index(movie)] = replacement
    return replacement


@app.patch(
    "/movies/{movie_id}", response_model=Movie, responses=NOT_FOUND, tags=["movies"]
)
def update_movie(movie_id: int, data: MovieUpdate):
    """Change only the fields that are sent. The other fields stay the same."""
    movie = find_movie(movie_id)
    movie.update(data.model_dump(exclude_unset=True))
    return movie


@app.delete(
    "/movies/{movie_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND,
    tags=["movies"],
)
def delete_movie(movie_id: int):
    """Delete a movie. The response has no body."""
    movie = find_movie(movie_id)
    movies.remove(movie)
