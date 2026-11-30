-- Movie API database (Backend Development, Weeks 4-5)
-- Run this file in the pgAdmin Query Tool of the backend_course database.
-- It can be run again at any time: it drops the table, creates it again and
-- inserts the starting movies, so it always gives the same clean state.
-- Week 5: title and director allow 255 characters, the same limit as the Joi
-- schemas in validation/movieValidation.js.

DROP TABLE IF EXISTS movies;

CREATE TABLE movies (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    director VARCHAR(255) NOT NULL,
    release_year INTEGER NOT NULL CHECK (release_year >= 1888)
);

INSERT INTO movies (
    title,
    director,
    release_year
)
VALUES
    ('Inception', 'Christopher Nolan', 2010),
    ('The Matrix', 'The Wachowskis', 1999),
    ('Parasite', 'Bong Joon-ho', 2019),
    ('Interstellar', 'Christopher Nolan', 2014),
    ('Spirited Away', 'Hayao Miyazaki', 2001);

SELECT *
FROM movies
ORDER BY id;
