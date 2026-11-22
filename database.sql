-- Movie API database (Backend Development, Week 4)
-- Run this file in the pgAdmin Query Tool of the backend_course database.
-- It can be run again at any time: it drops the table, creates it again and
-- inserts the starting movies, so it always gives the same clean state.

DROP TABLE IF EXISTS movies;

CREATE TABLE movies (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    director VARCHAR(200) NOT NULL,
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
