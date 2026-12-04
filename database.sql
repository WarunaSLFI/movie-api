-- Movie API database (Backend Development, Weeks 4-6)
-- Run this file in the pgAdmin Query Tool of the backend_course database.
-- It can be run again at any time: it drops the movies table, creates it
-- again and inserts the starting movies, so it always gives the same clean
-- movie data. The users table (Week 6) is only created if it does not exist
-- yet, so registered users and their roles are kept.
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


-- Week 6: users for authentication and authorization.
-- email is UNIQUE, so the same email cannot be registered twice.
-- password_hash stores a bcrypt hash (60 characters), never the password.
-- New users get the role 'user' by default; the CHECK constraint allows only
-- 'user' and 'admin'. An admin is made by changing the role here:
--   UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
CREATE TABLE IF NOT EXISTS users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT users_role_check
        CHECK (role IN ('user', 'admin'))
);

SELECT *
FROM users
ORDER BY id;
