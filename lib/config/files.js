/**
 * lib/config/files.js - Single source of truth for the project
 * configuration file location and metadata.
 *
 * The active config file is the first existing candidate in priority order:
 *   .rakitinrc.json, .rakitinrc, rakitin.config.json, rakitin.config.js
 * When none exists, new files are written to `.rakitinrc.json`.
 */

const fs = require("fs");
const path = require("path");

const SCHEMA_URL =
  "https://raw.githubusercontent.com/Reinvy/rakitin/main/rakitin.schema.json";

/** Config file candidates, highest priority first. */
const CONFIG_FILES = [
  ".rakitinrc.json",
  ".rakitinrc",
  "rakitin.config.json",
  "rakitin.config.js",
];

/**
 * Resolve the active config file for a project root.
 * `.js` configs are executable modules and therefore never editable JSON;
 * callers that need to write JSON must refuse instead of shadowing them.
 * @param {string} root Project root.
 * @returns {{name: string, file: string, path: string, exists: boolean, editable: boolean, isJs: boolean}}
 */
function resolveConfigFile(root = process.cwd()) {
  for (const candidate of CONFIG_FILES) {
    const fullPath = path.join(root, candidate);
    if (fs.existsSync(fullPath)) {
      const isJs = candidate.endsWith(".js");
      return {
        name: candidate,
        file: candidate,
        path: fullPath,
        exists: true,
        editable: !isJs,
        isJs,
      };
    }
  }
  const fallback = ".rakitinrc.json";
  return {
    name: fallback,
    file: fallback,
    path: path.join(root, fallback),
    exists: false,
    editable: true,
    isJs: false,
  };
}

/**
 * Seed the schema metadata every v3 config file needs to validate against
 * `rakitin.schema.json` without overwriting user-provided values.
 * @param {object} obj Existing config object.
 * @returns {object} A new object with `$schema` and `version` present.
 */
function ensureConfigMetadata(obj) {
  const next =
    obj && typeof obj === "object" && !Array.isArray(obj) ? { ...obj } : {};
  if (next.$schema === undefined) next.$schema = SCHEMA_URL;
  if (next.version === undefined) next.version = 3;
  return next;
}

module.exports = {
  SCHEMA_URL,
  CONFIG_FILES,
  resolveConfigFile,
  ensureConfigMetadata,
};
