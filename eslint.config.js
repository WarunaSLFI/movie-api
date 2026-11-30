import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/", "fastapi-movies/.venv/"] },
  js.configs.recommended,
  {
    // Server code: Node.js, ES Modules (import / export)
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.node,
    },
    rules: {
      // Express error handlers need all four parameters, even if next is unused
      "no-unused-vars": ["error", { argsIgnorePattern: "^next$" }],
    },
  },
];
