// Application setup: global middleware, the routers and the fallback and
// error handlers. The endpoints are in routes/ (movies.js and auth.js), the
// HTTP logic in controllers/, the SQL in models/ and the request checks
// (authentication, authorization, validation) in middleware/.
//
// config/db.js is imported first: it loads .env (config/env.js) before
// anything else reads process.env.
import { checkDatabaseConnection } from "./config/db.js";
import { JWT_EXPIRES_IN } from "./config/jwt.js";
import express from "express";
import morgan from "morgan";
import { pathToFileURL } from "node:url";
import movieRouter from "./routes/movies.js";
import authRouter from "./routes/auth.js";
import simpleLogger from "./middleware/simpleLogger.js";
import notFoundHandler from "./middleware/notFoundHandler.js";
import errorHandler from "./middleware/errorHandler.js";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

/* ---------- Global middleware ---------- */

if (process.argv.includes("--simple-logger")) {
  app.use(simpleLogger);
}

// Morgan is registered before express.json() on purpose, so it also logs the
// 400 responses for request bodies that are not valid JSON.
app.use(morgan("dev", { skip: () => process.env.NODE_ENV === "test" }));
app.use(express.json());

/* ---------- Routes ---------- */

// GET /health/database -> 200 OK with the database time, if SQL can be run
app.get("/health/database", async (req, res) => {
  const databaseTime = await checkDatabaseConnection();
  res.json({ status: "ok", databaseTime });
});

app.use("/auth", authRouter); // POST /auth/register, POST /auth/login, GET /auth/me
app.use("/movies", movieRouter);

/* ---------- Fallback and error handling (after all routes) ---------- */

app.use(notFoundHandler);
app.use(errorHandler);

/* ---------- Start ---------- */

// Start listening only when this file is run with `node app.js`, so the tests
// can import the app without starting a second server.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  app.listen(PORT, (error) => {
    if (error) throw error;
    console.log(`Movie API running at http://localhost:${PORT}/movies`);
    console.log(
      `Data storage: PostgreSQL database "${process.env.PGDATABASE}" on ${process.env.PGHOST}:${process.env.PGPORT}`,
    );
    console.log(
      `Auth: POST /auth/register, POST /auth/login (JWT valid for ${JWT_EXPIRES_IN})`,
    );
    // A new process id after every restart: the data is still the same.
    console.log(
      `Started ${new Date().toLocaleTimeString("en-GB")}, process ${process.pid}`,
    );
  });
}

export default app;
