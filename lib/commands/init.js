/**
 * lib/commands/init.js - `rakitin init`
 *
 * Creates `.rakitinrc.json`, the base router, the base ORM scaffolding and
 * (optionally) an Express project. `--dry-run` performs NO filesystem
 * mutation and NO child process: the express-generator invocation is
 * recorded as an `install` plan entry instead.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { detectProject } = require("../project/detector");
const {
  writeFileIfNotExistsSafe,
  updateJsonFile,
  mergeEnvExample,
  buildRoutesContent,
  overwriteWithBackup,
  isDryRun,
  runtime: safetyRuntime,
} = require("../safety");
const prisma = require("../generator/module/orm/prisma.orm");
const { ensureSequelizeDatabaseFile } = require("../generator/module/orm/sequelize.orm");
const { ensureMongooseDbConfig, ensureMongoEnv } = require("../generator/module/orm/mongoose.orm");
const { ensureDataSourceFile, ensureTypeormEnv } = require("../generator/module/orm/typeorm.orm");
const { ensureDependencies, ormToKind } = require("../deps/manifest");
const installer = require("../installer");
const logger = require("../utils/logger");
const { relativePosix } = require("../utils");
const { PRESETS, Config } = require("../config");
const {
  SCHEMA_URL,
  resolveConfigFile,
  ensureConfigMetadata,
} = require("../config/files");
const { runWithPluginInstall, installWarning } = require("./shared");

const VALID_ORMS = ["prisma", "sequelize", "mongoose", "typeorm", "none"];
const VALID_ARCHS = ["modular", "simple"];
const VALID_PMS = ["npm", "pnpm", "yarn", "bun"];

/**
 * @param {object} context result of buildContext()
 * @returns {Promise<object>} result envelope payload
 */
async function initCommand(context = {}) {
  const root = context.root || process.cwd();
  const created = [];
  const skipped = [];
  const record = (result, filePath) => {
    createdOrSkipped(result, created, skipped, root, filePath);
  };

  let detected = detectProject(root);

  const preset = context.preset;
  if (!PRESETS.includes(preset)) {
    throw new Error(`Preset tidak dikenal: "${preset}". Pilihan: ${PRESETS.join(", ")}`);
  }
  const orm = assertChoice("ORM", context.orm, VALID_ORMS);
  const arch = assertChoice("Arsitektur", context.arch, VALID_ARCHS);
  const pm = assertChoice("Package manager", context.pm || detected.packageManager || "npm", VALID_PMS);
  const autoIntegrate = context.autoIntegrateRouter !== false;
  const generateValidationLayer = context.generateValidationLayer ?? preset !== "basic";
  const generateTestFiles = context.generateTestFiles ?? preset === "advanced";

  warnIgnoredFlags(context, detected, { orm, arch, pm });

  const activeConfig = resolveConfigFile(root);
  if (activeConfig.exists && context.force && !activeConfig.editable) {
    throw new Error(
      `Config aktif "${activeConfig.name}" bukan JSON; edit file tersebut secara manual.`
    );
  }
  const configPath = activeConfig.exists
    ? activeConfig.path
    : path.join(root, ".rakitinrc.json");
  const exists = activeConfig.exists;

  if (exists && !context.force) {
    logger.warn(
      `Konfigurasi sudah ada di ${activeConfig.path} (gunakan --force untuk regenerasi dengan backup).`
    );
    const current = new Config().load(root).all();
    if (context.express && detected.hasExpress) {
      logger.warn(
        "--express diabaikan: proyek ini sudah memakai Express. Scaffolding dilewati."
      );
    }
    const reuseSteps = nextStepsFor(
      current.preset || preset,
      current.orm || orm,
      current.arch || arch,
      false
    );
    if (context.express && !detected.hasExpress) {
      reuseSteps.push(
        "Jalankan `rakitin init --force --express` untuk scaffold Express pada project ini."
      );
    }
    return {
      ok: true,
      created,
      skipped: [...skipped, relativePosix(root, configPath)],
      message: "Konfigurasi existing dipakai kembali (--force untuk menulis ulang).",
      nextSteps: reuseSteps,
      data: {
        configFile: relativePosix(root, configPath),
        reused: true,
        preset: current.preset || preset,
        orm: current.orm || orm,
        arch: current.arch || arch,
        packageManager: current.packageManager || pm,
        autoIntegrateRouter: current.autoIntegrateRouter ?? autoIntegrate,
        generateValidationLayer: current.generateValidationLayer ?? generateValidationLayer,
        generateTestFiles: current.generateTestFiles ?? generateTestFiles,
        detected,
      },
    };
  }

  let expressGenerated = false;
  let scaffoldInstall = null;
  if (context.express) {
    const scaffold = await scaffoldExpressProject(root, pm, context, detected);
    if (scaffold && scaffold.generated) {
      expressGenerated = true;
      mergeUnique(created, scaffold.created);
      mergeUnique(skipped, scaffold.skipped);
    }
    if (scaffold && scaffold.install) scaffoldInstall = scaffold.install;
    detected = detectProject(root);
  }

  record(ensureBaseRouter(root), path.join(root, "app", "routes", "index.js"));

  for (const entry of setupBaseOrm(root, orm)) {
    record(entry, entry.path);
  }

  if (expressGenerated) {
    const appResult = connectExpressApp(root);
    if (appResult.skipped !== "absent") record(appResult, appResult.path);
  }

  const configObject = ensureConfigMetadata({
    $schema: SCHEMA_URL,
    version: 3,
    preset,
    arch,
    orm,
    packageManager: pm,
    autoIntegrateRouter: autoIntegrate,
    generateValidationLayer,
    generateTestFiles,
    plugins: readExistingPlugins(configPath),
  });

  if (exists && context.force) {
    const result = updateJsonFile(configPath, () => configObject);
    createdOrSkipped(result, created, skipped, root, configPath);
  } else {
    const result = writeFileIfNotExistsSafe(
      configPath,
      `${JSON.stringify(configObject, null, 2)}\n`
    );
    record(result, configPath);
  }

  let installResult = { success: true, installed: [], skipped: [], failed: [] };
  if (orm !== "none") {
    installResult = await runWithPluginInstall(context, () =>
      ensureDependencies([ormToKind(orm)], {
        pm,
        install: context.install,
        silent: true,
        root,
      })
    );
  }

  const steps = nextStepsFor(preset, orm, arch, expressGenerated);
  if (scaffoldInstall && scaffoldInstall.success === false) {
    steps.push(
      "Instalasi dependency Express gagal. Jalankan instalasi manual lalu ulangi."
    );
  }
  const warning = installWarning(installResult);
  if (warning) steps.push(warning);

  return {
    ok: true,
    created,
    skipped,
    nextSteps: steps,
    data: {
      configFile: relativePosix(root, configPath),
      preset,
      orm,
      arch,
      packageManager: pm,
      autoIntegrateRouter: autoIntegrate,
      generateValidationLayer,
      generateTestFiles,
      expressGenerated,
      install: installResult,
      detected,
    },
  };
}

function createdOrSkipped(result, created, skipped, root, filePath) {
  const target = filePath || (result && result.path);
  if (!target) return;
  const relative = relativePosix(root, target);
  const bucket = result && result.skipped ? skipped : created;
  if (!bucket.includes(relative)) bucket.push(relative);
}

function mergeUnique(target, entries) {
  if (!Array.isArray(entries)) return;
  for (const entry of entries) {
    if (entry && !target.includes(entry)) target.push(entry);
  }
}

function assertChoice(label, value, allowed) {
  const normalized = String(value || "").toLowerCase();
  if (!allowed.includes(normalized)) {
    throw new Error(
      `${label} tidak dikenal: "${value}". Pilihan: ${allowed.join(", ")}`
    );
  }
  return normalized;
}

function readExistingPlugins(configPath) {
  try {
    if (!fs.existsSync(configPath)) return [];
    const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
    return Array.isArray(parsed.plugins) ? parsed.plugins : [];
  } catch {
    return [];
  }
}

function warnIgnoredFlags(context, detected, resolved) {
  if (!context.ormExplicit) return;
  const installed = Object.entries(detected.ormsInstalled || {}).find(([, present]) => present);
  if (installed && installed[0].toLowerCase() !== resolved.orm && resolved.orm !== "none") {
    logger.warn(`--orm ${resolved.orm} dipakai, walau ${installed[0]} terdeteksi di proyek.`);
  }
}

function nextStepsFor(preset, orm, arch, expressGenerated) {
  const steps = [];
  if (expressGenerated) steps.push("Jalankan server Express: npm start");
  steps.push(`Preset aktif: ${preset} (ORM: ${orm}, Arsitektur: ${arch})`);
  steps.push("Buat modul pertama Anda: rakitin add module <nama-modul>");
  steps.push("Jalankan health-check: rakitin doctor");
  return steps;
}

/**
 * Scaffold an Express project with `express-generator` into a temp directory,
 * then merge generated files into the target through the safety layer.
 * In dry-run mode nothing is executed: the invocation is recorded.
 * @param {string} root
 * @param {string} pm
 * @param {object} context
 * @param {object} [detected]
 * @returns {Promise<{generated: boolean, created?: string[], skipped?: string[], install?: object}>}
 */
async function scaffoldExpressProject(root, pm = "npm", context = {}, detected = detectProject(root)) {
  if (detected && detected.hasExpress) {
    logger.warn(
      "--express diabaikan: proyek ini sudah memakai Express. Scaffolding dilewati."
    );
    return { generated: false };
  }

  if (isDryRun()) {
    safetyRuntime.plan.push({
      op: "install",
      path: "npx --yes express-generator --no-view <temp>",
    });
    return { generated: false };
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rakitin-express-"));
  try {
    logger.info("Membuat project Express baru dengan express-generator...");
    try {
      await installer.internals.execCommand(
        { command: "npx", args: ["--yes", "express-generator", "--no-view", tempDir] },
        { stdio: "pipe", cwd: root }
      );
    } catch (error) {
      throw new Error(`Gagal membuat project Express: ${error.message}`, {
        cause: error,
      });
    }

    const created = [];
    const skipped = [];
    const record = (result, filePath) => {
      createdOrSkipped(result, created, skipped, root, filePath || result?.path);
    };

    mergeGeneratedExpressFiles(tempDir, root, record);
    const packageResult = mergeExpressPackageJson(tempDir, root);
    if (packageResult) record(packageResult.result, packageResult.path);

    let install = null;
    if (context.install !== false) {
      logger.info(`Menginstall dependency Express menggunakan ${pm}...`);
      install = await runWithPluginInstall(context, () =>
        installer.installProjectDependencies({
          packageManager: pm,
          silent: true,
          root,
        })
      );
    }

    logger.success("Scaffolding Express project berhasil dibuat.");
    return { generated: true, created, skipped, install };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

/** Recursively list files under `dir` as relative POSIX paths. */
function listGeneratedFiles(dir, base = dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listGeneratedFiles(full, base, out);
    } else if (entry.isFile()) {
      out.push(path.relative(base, full).split(path.sep).join("/"));
    }
  }
  return out;
}

/** Merge every generated file except package.json through the safety layer. */
function mergeGeneratedExpressFiles(sourceDir, targetRoot, record) {
  for (const relative of listGeneratedFiles(sourceDir)) {
    if (relative === "package.json") continue;
    const sourcePath = path.join(sourceDir, relative);
    const targetPath = path.join(targetRoot, relative);
    const content = fs.readFileSync(sourcePath);
    const result = writeFileIfNotExistsSafe(targetPath, content);
    record(result, targetPath);
  }
}

/**
 * Merge generated package.json metadata: write the generated file when the
 * target has none, otherwise add only missing dependencies/devDependencies/
 * scripts keys (never replace existing user values).
 */
function mergeExpressPackageJson(sourceDir, targetRoot) {
  const generatedPath = path.join(sourceDir, "package.json");
  if (!fs.existsSync(generatedPath)) return null;
  const targetPath = path.join(targetRoot, "package.json");
  if (!fs.existsSync(targetPath)) {
    return {
      path: targetPath,
      result: writeFileIfNotExistsSafe(
        targetPath,
        fs.readFileSync(generatedPath, "utf8")
      ),
    };
  }

  const generated = JSON.parse(fs.readFileSync(generatedPath, "utf8"));
  const outcome = updateJsonFile(targetPath, (pkg) => {
    let changed = false;
    const next = { ...pkg };
    for (const section of ["dependencies", "devDependencies", "scripts"]) {
      const additions =
        generated[section] && typeof generated[section] === "object"
          ? generated[section]
          : null;
      if (!additions) continue;
      const existing =
        next[section] && typeof next[section] === "object" ? { ...next[section] } : {};
      let sectionChanged = false;
      for (const [key, value] of Object.entries(additions)) {
        if (!Object.prototype.hasOwnProperty.call(existing, key)) {
          existing[key] = value;
          sectionChanged = true;
        }
      }
      if (sectionChanged) {
        next[section] = existing;
        changed = true;
      }
    }
    return changed ? next : false;
  });
  return { path: targetPath, result: outcome };
}

/**
 * Ensure `app/routes/index.js` exists with the managed marker region.
 * @param {string} root
 * @returns {{written: boolean, skipped: "exists"|null, path: string}}
 */
function ensureBaseRouter(root) {
  const routerPath = path.join(root, "app", "routes", "index.js");
  const { content } = buildRoutesContent(null, "");
  const result = writeFileIfNotExistsSafe(routerPath, content);
  return { ...result, path: routerPath };
}

/**
 * Base ORM scaffolding (schema files, client singletons, env sections).
 * @param {string} root
 * @param {string} orm
 * @returns {Array<{written: boolean, skipped: "exists"|null, path: string}>}
 */
function setupBaseOrm(root, orm) {
  const entries = [];
  const push = (entry) => {
    if (entry) entries.push(entry);
  };

  switch (orm) {
    case "prisma":
      push(prisma.ensurePrismaBaseSchema(root));
      push(prisma.ensurePrismaConfigFile(root));
      push(prisma.ensurePrismaDbConfig(root));
      push(prisma.ensureEnvDatabaseUrl(root));
      break;
    case "mongoose":
      push(ensureMongooseDbConfig(root));
      push(ensureMongoEnv(root));
      break;
    case "sequelize":
      push(ensureSequelizeDatabaseFile(root));
      push(mergeEnvSection(root, "SEQUELIZE", SEQUELIZE_ENV));
      break;
    case "typeorm":
      push(ensureDataSourceFile(root));
      push(ensureTypeormEnv(root));
      break;
    case "none":
    default:
      break;
  }
  return entries;
}

const SEQUELIZE_ENV = `DB_NAME=rakitin_db
DB_USER=root
DB_PASSWORD=
DB_HOST=localhost
DB_PORT=3306
DB_DIALECT=mysql`;

function mergeEnvSection(root, marker, content) {
  const result = mergeEnvExample(root, marker, content);
  return { written: result.written, skipped: result.skipped, path: result.path };
}

/**
 * Wire `app/routes` into a scaffolded `app.js` at `/api`.
 * @param {string} root
 * @returns {boolean} true when app.js was modified
 */
function connectExpressApp(root) {
  const appPath = path.join(root, "app.js");
  if (!fs.existsSync(appPath)) return { written: false, skipped: "absent", path: appPath };

  const src = fs.readFileSync(appPath, "utf8");
  if (src.includes("app/routes") || src.includes("app.use('/api'")) {
    return { written: false, skipped: "exists", path: appPath };
  }

  const exportIdx = src.lastIndexOf("module.exports = app;");
  const injection =
    "\n// Rakitin API routes\nconst rakitinRouter = require('./app/routes');\napp.use('/api', rakitinRouter);\n\n";
  const updated =
    exportIdx === -1
      ? `${src.trimEnd()}\n${injection}`
      : src.slice(0, exportIdx) + injection + src.slice(exportIdx);

  const result = overwriteWithBackup(appPath, updated);
  return {
    written: result.written,
    skipped: null,
    backedUp: result.backedUp,
    backupPath: result.backupPath,
    path: appPath,
  };
}

module.exports = {
  initCommand,
  scaffoldExpressProject,
  connectExpressApp,
  setupBaseOrm,
  ensureBaseRouter,
  SCHEMA_URL,
  VALID_ORMS,
  VALID_ARCHS,
  VALID_PMS,
};
