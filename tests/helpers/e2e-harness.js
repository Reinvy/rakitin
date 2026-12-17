"use strict";

/**
 * Framework-agnostic E2E harness for rakitin (used by Jest and the standalone
 * `tests/scripts/test-real-project.js`).
 *
 * Everything is hermetic: projects live in mkdtemp sandboxes under
 * `global.tempDir` (Jest) or `os.tmpdir()` (standalone), CLI runs spawn the
 * real binary with --no-install by default, and runtime probes run `node -e`
 * with a temporary `node_modules` symlink to the repo's devDependencies.
 */

const { spawnSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert/strict");

const REPO_ROOT = path.resolve(__dirname, "../..");
const CLI = path.join(REPO_ROOT, "bin", "rakitin.js");
const PKG_VERSION = require(path.join(REPO_ROOT, "package.json")).version;

/* ------------------------------------------------------------------ */
/* Sandboxes / projects                                                */
/* ------------------------------------------------------------------ */

function sandboxBase() {
  if (global.tempDir && fs.existsSync(global.tempDir)) return global.tempDir;
  return os.tmpdir();
}

/** Create an isolated directory under the suite temp dir or os.tmpdir(). */
function makeSandbox(prefix = "rakitin-e2e-") {
  return fs.mkdtempSync(path.join(sandboxBase(), prefix));
}

function removeDir(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // best-effort cleanup
  }
}

/** Run a scenario inside a fresh sandbox and always clean it up. */
async function withSandbox(fn, prefix = "rakitin-e2e-") {
  const dir = makeSandbox(prefix);
  try {
    return await fn(dir);
  } finally {
    removeDir(dir);
  }
}

/**
 * Seed a project package.json (mkdir if needed) with express + any feature
 * dependencies. Accepts either `(dir, options)` or `(options)` (creates its
 * own sandbox and returns the directory).
 * @param {string|object} [dirOrOptions]
 * @param {object} [maybeOptions]
 * @returns {string} project directory
 */
function makeProject(dirOrOptions, maybeOptions) {
  let dir;
  let options;
  if (typeof dirOrOptions === "string") {
    dir = dirOrOptions;
    options = maybeOptions || {};
  } else {
    options = dirOrOptions || {};
    dir = makeSandbox("rakitin-project-");
  }
  fs.mkdirSync(dir, { recursive: true });

  const dependencies = {};
  if (options.express !== false) dependencies.express = "^4.19.2";
  const deps = options.deps || {};
  if (Array.isArray(deps)) {
    for (const name of deps) {
      if (!(name in dependencies)) dependencies[name] = "^1.0.0";
    }
  } else {
    Object.assign(dependencies, deps);
  }

  const pkg = {
    name: options.name || "e2e-app",
    version: options.version || "1.0.0",
    ...(Object.keys(dependencies).length ? { dependencies } : {}),
    ...(options.scripts ? { scripts: { ...options.scripts } } : {}),
    ...(options.rakitin ? { rakitin: options.rakitin } : {}),
  };
  fs.writeFileSync(
    path.join(dir, "package.json"),
    `${JSON.stringify(pkg, null, 2)}\n`,
    "utf8"
  );
  return dir;
}

/* ------------------------------------------------------------------ */
/* CLI runner                                                          */
/* ------------------------------------------------------------------ */

function baseEnv(extraEnv = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith("RAKITIN_")) delete env[key];
  }
  for (const [key, value] of Object.entries(extraEnv || {})) {
    if (value === undefined) delete env[key];
    else env[key] = String(value);
  }
  return env;
}

/**
 * Spawn the real CLI binary.
 * @param {string} dir Default cwd (use `options.cwd` to test --cwd).
 * @param {string[]} args
 * @param {{noInstall?: boolean, env?: object, cwd?: string, timeout?: number}} [options]
 */
function runCli(dir, args = [], options = {}) {
  const finalArgs = [...args];
  if (options.noInstall !== false && !finalArgs.includes("--no-install")) {
    finalArgs.push("--no-install");
  }
  const env = baseEnv(options.env || {});
  const res = spawnSync(process.execPath, [CLI, ...finalArgs], {
    cwd: options.cwd || dir || process.cwd(),
    encoding: "utf8",
    env,
    timeout: options.timeout || 60000,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (res.error) throw res.error;
  return res;
}

function parseEnvelope(res) {
  const trimmed = String(res.stdout || "").trim();
  assert.ok(trimmed.startsWith("{") && trimmed.endsWith("}"), `stdout must be one JSON object, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
  let envelope;
  try {
    envelope = JSON.parse(trimmed);
  } catch (error) {
    throw new Error(`stdout bukan JSON valid: ${error.message}\n${res.stdout}`, {
      cause: error,
    });
  }
  return envelope;
}

function assertEnvelopeContract(envelope, { ok = true } = {}) {
  assert.equal(envelope.ok, ok, `envelope.ok expected ${ok}: ${JSON.stringify(envelope)}`);
  if (ok) {
    assert.ok(Array.isArray(envelope.created), "envelope.created must be an array");
    assert.ok(Array.isArray(envelope.skipped), "envelope.skipped must be an array");
    assert.ok(Array.isArray(envelope.nextSteps), "envelope.nextSteps must be an array");
  } else {
    assert.equal(typeof envelope.error, "string", "failure envelope needs error string");
  }
}

/** Run a successful `--json` command. */
function runJson(dir, args = [], options = {}) {
  const finalArgs = args.includes("--json") ? args : [...args, "--json"];
  const res = runCli(dir, finalArgs, options);
  assert.equal(
    res.status,
    0,
    `CLI gagal (${finalArgs.join(" ")}):\nstatus=${res.status}\nstdout=${res.stdout}\nstderr=${res.stderr}`
  );
  const envelope = parseEnvelope(res);
  assertEnvelopeContract(envelope, { ok: true });
  return { res, envelope };
}

/** Run a failing `--json` command (exit 1 + `{ok:false,error}`). */
function runJsonError(dir, args = [], options = {}) {
  const finalArgs = args.includes("--json") ? args : [...args, "--json"];
  const res = runCli(dir, finalArgs, options);
  assert.equal(
    res.status,
    1,
    `CLI expected exit 1 (${finalArgs.join(" ")}):\nstatus=${res.status}\nstdout=${res.stdout}\nstderr=${res.stderr}`
  );
  const envelope = parseEnvelope(res);
  assertEnvelopeContract(envelope, { ok: false });
  return { res, envelope };
}

/** Run a successful JSON command using env-only `RAKITIN_JSON=1` (no --json). */
function runEnvJson(dir, args = [], options = {}) {
  assert.ok(!args.includes("--json"), "runEnvJson must not pass --json");
  const res = runCli(dir, args, {
    ...options,
    env: { ...(options.env || {}), RAKITIN_JSON: "1" },
  });
  assert.equal(
    res.status,
    0,
    `CLI env-json gagal (${args.join(" ")}):\nstatus=${res.status}\nstdout=${res.stdout}\nstderr=${res.stderr}`
  );
  const envelope = parseEnvelope(res);
  assertEnvelopeContract(envelope, { ok: true });
  return { res, envelope };
}

/* ------------------------------------------------------------------ */
/* Filesystem helpers                                                  */
/* ------------------------------------------------------------------ */

function sha256(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/** Sorted recursive file list (POSIX project-relative). */
function listFiles(dir, base = dir) {
  const out = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out.sort();
}

/**
 * Snapshot directories AND file contents (sha256) so dry-run checks detect
 * empty directory creation and content edits too.
 */
function snapshotTree(dir) {
  const dirs = [];
  const files = {};
  function walk(current, relBase) {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        dirs.push(rel);
        walk(full, rel);
      } else if (entry.isSymbolicLink()) {
        files[rel] = `symlink:${fs.readlinkSync(full)}`;
      } else if (entry.isFile()) {
        files[rel] = sha256(fs.readFileSync(full));
      }
    }
  }
  walk(dir, "");
  return { dirs: dirs.sort(), files };
}

/** `node --check` every emitted `.js` file (including root config files). */
function assertAllJsSyntax(dir) {
  const files = listFiles(dir).filter(
    (file) => file.endsWith(".js") && !file.split("/").includes("node_modules")
  );
  assert.ok(files.length > 0, "expected at least one generated .js file");
  for (const file of files) {
    const res = spawnSync(process.execPath, ["--check", path.join(dir, file)], {
      encoding: "utf8",
    });
    assert.equal(res.status, 0, `node --check gagal untuk ${file}:\n${res.stderr}`);
  }
  return files;
}

function assertCreatedExist(dir, entries) {
  for (const entry of entries) {
    assert.equal(typeof entry, "string", "created entry must be string");
    assert.ok(!entry.startsWith("/"), `created entry must be relative: ${entry}`);
    assert.ok(!entry.includes("\\"), `created entry must be POSIX: ${entry}`);
    assert.ok(fs.existsSync(path.join(dir, entry)), `missing on disk: ${entry}`);
  }
}

/* ------------------------------------------------------------------ */
/* Runtime probes                                                      */
/* ------------------------------------------------------------------ */

/** Temporarily symlink `<project>/node_modules` to the repo's node_modules. */
function linkRepoNodeModules(dir) {
  const target = path.join(dir, "node_modules");
  if (!fs.existsSync(target)) {
    fs.symlinkSync(path.join(REPO_ROOT, "node_modules"), target, "dir");
  }
  return () => {
    try {
      if (fs.lstatSync(target).isSymbolicLink()) fs.unlinkSync(target);
    } catch {
      // ignore
    }
  };
}

/** Run a Node script in the project dir and parse its stdout as JSON. */
function runNodeProbe(dir, source, options = {}) {
  const res = spawnSync(process.execPath, ["-e", source], {
    cwd: dir,
    encoding: "utf8",
    env: baseEnv(options.env || {}),
    timeout: options.timeout || 60000,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (res.status !== 0) {
    throw new Error(`Node probe gagal (exit ${res.status}):\n${res.stderr || res.stdout}`);
  }
  try {
    return JSON.parse(String(res.stdout || "").trim());
  } catch (error) {
    throw new Error(
      `Node probe output bukan JSON: ${error.message}\nstdout=${res.stdout}\nstderr=${res.stderr}`,
      { cause: error }
    );
  }
}

/* ------------------------------------------------------------------ */
/* Fake package-manager shims                                          */
/* ------------------------------------------------------------------ */

/**
 * Write executable shims for npm/pnpm/yarn/bun/npx into `binDir`.
 * They append `<name> <args>` to `logPath`; with `scaffold: true` the npx
 * shim creates a minimal Express-generator scaffold in the target temp dir;
 * with `fail: true` all shims exit 1.
 */
function createFakePms(options = {}) {
  const binDir = options.binDir || makeSandbox("rakitin-bin-");
  const logPath = options.logPath || path.join(binDir, "invocations.log");
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(logPath, "", "utf8");

  const script = `#!${process.execPath}
const fs = require("fs");
const path = require("path");
const name = path.basename(process.argv[1]);
const args = process.argv.slice(2);
const log = process.env.FAKE_PM_LOG;
if (log) fs.appendFileSync(log, name + " " + args.join(" ") + "\\n");
if (name === "npx" && process.env.FAKE_NPX_SCAFFOLD === "1") {
  const idx = args.indexOf("--no-view");
  const target = idx >= 0 ? args[idx + 1] : args[args.length - 1];
  if (target) {
    fs.mkdirSync(path.join(target, "bin"), { recursive: true });
    fs.mkdirSync(path.join(target, "routes"), { recursive: true });
    fs.mkdirSync(path.join(target, "public"), { recursive: true });
    fs.writeFileSync(
      path.join(target, "package.json"),
      JSON.stringify({
        name: "generated-express-app",
        version: "0.0.0",
        private: true,
        scripts: { start: "node ./bin/www" },
        dependencies: {
          "cookie-parser": "~1.4.4",
          debug: "~2.6.9",
          express: "~4.16.1",
          morgan: "~1.9.1",
        },
      }, null, 2) + "\\n"
    );
    fs.writeFileSync(
      path.join(target, "app.js"),
      "const express = require('express');\\nconst app = express();\\napp.get('/', (req, res) => res.send('ok'));\\nmodule.exports = app;\\n"
    );
    fs.writeFileSync(
      path.join(target, "bin", "www"),
      "#!/usr/bin/env node\\nconst app = require('../app');\\nmodule.exports = app;\\n"
    );
    fs.writeFileSync(
      path.join(target, "routes", "index.js"),
      "const express = require('express');\\nconst router = express.Router();\\nrouter.get('/', (req, res) => res.send('ok'));\\nmodule.exports = router;\\n"
    );
    fs.writeFileSync(path.join(target, "public", "README.txt"), "generated public\\n");
  }
}
if (process.env.FAKE_PM_FAIL === "1") {
  process.stderr.write("fake package manager failure\\n");
  process.exit(1);
}
process.exit(0);
`;
  for (const name of ["npm", "pnpm", "yarn", "bun", "npx"]) {
    const file = path.join(binDir, name);
    fs.writeFileSync(file, script, "utf8");
    fs.chmodSync(file, 0o755);
  }

  const env = {
    PATH: `${binDir}${path.delimiter}${process.env.PATH || ""}`,
    FAKE_PM_LOG: logPath,
  };
  if (options.scaffold === true) env.FAKE_NPX_SCAFFOLD = "1";
  if (options.fail === true) env.FAKE_PM_FAIL = "1";

  return {
    binDir,
    logPath,
    env,
    readLog() {
      try {
        return fs.readFileSync(logPath, "utf8");
      } catch {
        return "";
      }
    },
    clearLog() {
      fs.writeFileSync(logPath, "", "utf8");
    },
  };
}

/** Run the repo's Jest binary inside a generated project. */
function runProjectJest(dir, args = [], options = {}) {
  const jestBin = path.join(REPO_ROOT, "node_modules", "jest", "bin", "jest.js");
  const env = baseEnv(options.env || {});
  return spawnSync(
    process.execPath,
    [jestBin, "--runInBand", "--watchAll=false", ...args],
    {
      cwd: dir,
      encoding: "utf8",
      env,
      timeout: options.timeout || 120000,
      maxBuffer: 10 * 1024 * 1024,
    }
  );
}

module.exports = {
  REPO_ROOT,
  CLI,
  PKG_VERSION,
  makeSandbox,
  removeDir,
  withSandbox,
  makeProject,
  runCli,
  runJson,
  runJsonError,
  runEnvJson,
  parseEnvelope,
  listFiles,
  snapshotTree,
  assertAllJsSyntax,
  assertCreatedExist,
  linkRepoNodeModules,
  runNodeProbe,
  createFakePms,
  runProjectJest,
  sha256,
};
