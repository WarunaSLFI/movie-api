"""Automated tests for the FastAPI Movie API. Run with: pytest

The same scenarios as the Swagger UI tests in the study diary (Task 5).
TestClient sends the requests to the app directly, so no server has to run.
"""

import copy

import pytest
from fastapi.testclient import TestClient

import main

client = TestClient(main.app)
START_MOVIES = copy.deepcopy(main.movies)
NEW_MOVIE = {"title": "Arrival", "year": 2016, "genre": "Sci-Fi"}


@pytest.fixture(autouse=True)
def reset_data():
    # Every test starts from the same five movies.
    main.movies[:] = copy.deepcopy(START_MOVIES)
    main.next_id = 6


def titles(movies):
    return [movie["title"] for movie in movies]


def error_fields(response):
    """The fields that FastAPI / Pydantic rejected, e.g. ["body", "year"]."""
    return [error["loc"] for error in response.json()["detail"]]


# ---------- Setup ----------


def test_root_says_hello():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "Hello from FastAPI"}


def test_swagger_ui_and_openapi_are_generated():
    assert client.get("/docs").status_code == 200
    paths = client.get("/openapi.json").json()["paths"]
    assert set(paths["/movies"]) == {"get", "post"}
    assert set(paths["/movies/{movie_id}"]) == {"get", "put", "patch", "delete"}


# ---------- GET ----------


def test_get_all_movies():
    response = client.get("/movies")
    assert response.status_code == 200
    assert response.json() == START_MOVIES


def test_get_existing_movie():
    response = client.get("/movies/1")
    assert response.status_code == 200
    assert response.json() == START_MOVIES[0]


def test_get_missing_movie_is_404():
    response = client.get("/movies/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Movie not found"}


def test_id_that_is_not_a_number_is_422():
    response = client.get("/movies/abc")
    assert response.status_code == 422
    assert error_fields(response) == [["path", "movie_id"]]


# ---------- POST ----------


def test_valid_post_creates_movie():
    response = client.post("/movies", json=NEW_MOVIE)
    assert response.status_code == 201
    assert response.json() == {"id": 6, **NEW_MOVIE}
    assert client.get("/movies/6").json()["title"] == "Arrival"


def test_post_with_text_as_year_is_422():
    response = client.post("/movies", json={**NEW_MOVIE, "year": "not a year"})
    assert response.status_code == 422
    assert error_fields(response) == [["body", "year"]]
    assert len(client.get("/movies").json()) == 5  # nothing was added


def test_post_with_year_as_numeric_text_is_422():
    # strict=True: "2016" is text, not a number
    response = client.post("/movies", json={**NEW_MOVIE, "year": "2016"})
    assert response.status_code == 422


def test_post_reports_every_invalid_field():
    response = client.post("/movies", json={"title": "   ", "year": 1700})
    assert response.status_code == 422
    assert error_fields(response) == [
        ["body", "title"],
        ["body", "year"],
        ["body", "genre"],
    ]


def test_post_trims_text_and_ignores_unknown_fields():
    response = client.post(
        "/movies", json={"id": 99, "title": "  Dune ", "year": 2021, "genre": "Sci-Fi"}
    )
    assert response.status_code == 201
    assert response.json() == {
        "id": 6,
        "title": "Dune",
        "year": 2021,
        "genre": "Sci-Fi",
    }


def test_broken_json_is_422():
    response = client.post(
        "/movies",
        content='{"title": "Broken"',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["type"] == "json_invalid"


def test_ids_are_not_reused_after_delete():
    client.post("/movies", json=NEW_MOVIE)  # id 6
    client.delete("/movies/6")
    response = client.post("/movies", json=NEW_MOVIE)
    assert response.json()["id"] == 7


# ---------- PUT ----------


def test_put_replaces_movie_and_keeps_id():
    replacement = {"title": "Inception (2010)", "year": 2010, "genre": "Action"}
    response = client.put("/movies/1", json={**replacement, "id": 42})
    assert response.status_code == 200
    assert response.json() == {"id": 1, **replacement}
    assert client.get("/movies/1").json() == {"id": 1, **replacement}


def test_put_needs_every_field():
    response = client.put("/movies/1", json={"title": "Only a title"})
    assert response.status_code == 422
    assert error_fields(response) == [["body", "year"], ["body", "genre"]]
    assert client.get("/movies/1").json() == START_MOVIES[0]


def test_put_missing_movie_is_404():
    assert client.put("/movies/999", json=NEW_MOVIE).status_code == 404


# ---------- PATCH ----------


def test_patch_changes_only_sent_fields():
    response = client.patch("/movies/2", json={"year": 2000})
    assert response.status_code == 200
    assert response.json() == {
        "id": 2,
        "title": "The Matrix",
        "year": 2000,
        "genre": "Sci-Fi",
    }


def test_patch_with_empty_body_is_422():
    response = client.patch("/movies/2", json={})
    assert response.status_code == 422
    assert "send at least one" in response.json()["detail"][0]["msg"]


def test_patch_with_null_is_422():
    response = client.patch("/movies/2", json={"genre": None})
    assert response.status_code == 422
    assert client.get("/movies/2").json()["genre"] == "Sci-Fi"


def test_patch_with_invalid_value_is_422():
    response = client.patch("/movies/2", json={"year": "two thousand"})
    assert response.status_code == 422
    assert client.get("/movies/2").json()["year"] == 1999


def test_patch_missing_movie_is_404():
    assert client.patch("/movies/999", json={"year": 2000}).status_code == 404


# ---------- DELETE ----------


def test_delete_removes_movie():
    response = client.delete("/movies/3")
    assert response.status_code == 204
    assert response.content == b""
    assert client.get("/movies/3").status_code == 404
    assert "Parasite" not in titles(client.get("/movies").json())


def test_delete_twice_is_404():
    client.delete("/movies/3")
    response = client.delete("/movies/3")
    assert response.status_code == 404
    assert response.json() == {"detail": "Movie not found"}


# ---------- Query parameters ----------


def test_min_year_filters_movies():
    response = client.get("/movies", params={"minYear": 2010})
    assert response.status_code == 200
    assert titles(response.json()) == ["Inception", "Parasite", "Interstellar"]


def test_invalid_min_year_is_422():
    response = client.get("/movies", params={"minYear": "abc"})
    assert response.status_code == 422
    assert error_fields(response) == [["query", "minYear"]]


def test_genre_filter_is_case_insensitive():
    response = client.get("/movies", params={"genre": "sci-fi"})
    assert titles(response.json()) == ["Inception", "The Matrix", "Interstellar"]


def test_sort_by_year_and_title():
    by_year = client.get("/movies", params={"sort": "year"}).json()
    assert [movie["year"] for movie in by_year] == [1999, 2001, 2010, 2014, 2019]
    by_title = client.get("/movies", params={"sort": "title"}).json()
    assert titles(by_title) == sorted(titles(START_MOVIES))


def test_invalid_sort_is_422():
    response = client.get("/movies", params={"sort": "director"})
    assert response.status_code == 422


def test_combined_query_and_original_order_is_kept():
    response = client.get(
        "/movies", params={"genre": "Sci-Fi", "minYear": 2000, "sort": "year"}
    )
    assert titles(response.json()) == ["Inception", "Interstellar"]
    assert client.get("/movies").json() == START_MOVIES  # sorting used a copy


def test_no_match_is_empty_list():
    response = client.get("/movies", params={"genre": "Western"})
    assert response.status_code == 200
    assert response.json() == []


# ---------- Fallback ----------


def test_unknown_route_is_404():
    response = client.get("/does-not-exist")
    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}
