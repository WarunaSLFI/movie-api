// User Model: all User-related SQL of the application.
//
// The same rules as in the Movie Model: parameterized SQL ($1, $2, ...) for
// every value, plain JavaScript data back, and nothing about Express or HTTP.
//
// Only findByEmail() returns the password hash, because login needs it to
// check the password. The other functions return the public columns only, so
// a hash can never reach a response by accident.
import pool from "../config/db.js";

// The columns that may be sent to a client.
const PUBLIC_COLUMNS = 'id, email, role, created_at AS "createdAt"';

// One user with the password hash, or null if there is no user with this
// email. Emails are stored in lowercase (the Joi schemas lowercase them).
export async function findByEmail(email) {
  const result = await pool.query(
    `SELECT id, email, password_hash, role
     FROM users
     WHERE email = $1`,
    [email],
  );
  return result.rows[0] ?? null;
}

// One user without the password hash, or null if there is no user with this
// id. Used by GET /auth/me.
export async function findById(id) {
  const result = await pool.query(
    `SELECT ${PUBLIC_COLUMNS}
     FROM users
     WHERE id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

// Inserts a new user and returns it without the password hash. The role is
// not sent: PostgreSQL gives every new user the default role 'user'.
export async function create(email, passwordHash) {
  const result = await pool.query(
    `INSERT INTO users (email, password_hash)
     VALUES ($1, $2)
     RETURNING ${PUBLIC_COLUMNS}`,
    [email, passwordHash],
  );
  return result.rows[0];
}
