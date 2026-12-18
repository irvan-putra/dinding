// Lint for the check tools. CI only; nothing here changes the app.
const js = require("@eslint/js"),
  globals = require("globals");

// The rules that stop a failure going quiet, from cetakan's README, "What a failure does".
// They are the mechanical half of that policy: a catch that says nothing and does nothing, a
// catch that only rethrows, a thrown string instead of an Error, and a function that accepts
// and drops its arguments all fail here rather than passing silently.
const failuresSurface = {
  "no-empty": ["error", { allowEmptyCatch: false }],
  "no-useless-catch": "error",
  "no-throw-literal": "error",
  "no-empty-function": "error",
};

module.exports = [
  { ignores: [".tools/**", "coverage/**", "build/**", "app/build/**"] },
  {
    files: ["tools/**/*.js", "eslint.config.js"],
    languageOptions: {
      sourceType: "commonjs",
      ecmaVersion: 2022,
      globals: { ...globals.node },
    },
    rules: { ...js.configs.recommended.rules, ...failuresSurface },
  },
  {
    // Two files carry an empty function body on purpose. bootstrap.js's default `say` says
    // nothing until a caller gives it a logger, and the tests' stubs (a console that accepts
    // and drops, a fake event's preventDefault) exist to be silent. Named file by file, and
    // only the kind those stubs are written as, rather than turning the rule off for all of
    // tools.
    files: ["tools/bootstrap.js", "tools/unit_tests.js"],
    rules: { "no-empty-function": ["error", { allow: ["arrowFunctions"] }] },
  },
];
