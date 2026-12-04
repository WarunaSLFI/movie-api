// Loads the settings from .env into process.env.
//
// Every config module that reads process.env imports this file first. With ES
// Modules every import runs before the code of the importing file, so this is
// the only reliable way to load .env before the settings are read.
// dotenv never overwrites a variable that is already set, so the tests can
// choose their own database before this file runs.
import dotenv from "dotenv";

dotenv.config({ quiet: true });
