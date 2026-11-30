// Database configuration: one PostgreSQL connection pool for the whole
// application. The Models use it to run SQL.
//
// .env is loaded here, before the pool is created. With ES Modules every
// import runs before the code of the importing file, so app.js could not load
// .env early enough for this module.
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config({ quiet: true });

// The settings come from environment variables (.env), so no credentials are
// written in the code.
const pool = new Pool({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT),
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
});

// An idle connection can fail, for example if PostgreSQL is restarted.
// Without this listener that error would crash the whole server.
pool.on("error", (error) => {
  console.error("Unexpected error on an idle PostgreSQL connection:", error);
});

// Used by GET /health/database: returns the database time if SQL can be run.
export async function checkDatabaseConnection() {
  const result = await pool.query("SELECT NOW() AS database_time");
  return result.rows[0].database_time;
}

export default pool;
