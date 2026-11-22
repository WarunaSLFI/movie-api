const { Pool } = require("pg");

// One connection pool for the whole application. The settings come from
// environment variables (.env), so no credentials are written in the code.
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

module.exports = pool;
