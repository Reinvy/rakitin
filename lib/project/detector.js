/**
 * lib/project/detector.js - Inspect an existing project so every
 * generator can integrate instead of overwrite ("detect-first" principle).
 */

const fs = require("fs");
const path = require("path");
const { getPaths } = require("../constants");
const { getPackageManager } = require("../installer");
const { resolveConfigFile } = require("../config/files");

/** Read package.json plus the parse error when it exists but is corrupt. */
function readPackageJsonInfo(root) {
  const pkgPath = path.join(root, "package.json");
  if (!fs.existsSync(pkgPath)) return { pkg: null, error: null };
  try {
    return { pkg: JSON.parse(fs.readFileSync(pkgPath, "utf8")), error: null };
  } catch (error) {
    return { pkg: null, error };
  }
}

/** Fields of a dependency we care about (dependency-less detection). */
function readPackageJson(root) {
  return readPackageJsonInfo(root).pkg;
}

function listDependencies(pkg) {
  if (!pkg) return {};
  return { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
}

function normalizeModuleName(name) {
  return String(name)
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

/** A dangling symlink (or permission error) must never abort detection. */
function isDirectorySafe(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function detectModuleArchitecture(moduleDir, kebabName) {
  if (fs.existsSync(path.join(moduleDir, "routes", `${kebabName}.router.js`))) {
    return "modular";
  }
  if (fs.existsSync(path.join(moduleDir, `${kebabName}.controller.js`))) {
    return "simple";
  }
  return null;
}

/**
 * Build a full picture of the target project.
 * @param {string} [root] Defaults to process.cwd().
 * @returns {object} Structural summary used by commands & flags.
 */
function detectProject(root = process.cwd()) {
  const pkgInfo = readPackageJsonInfo(root);
  const pkg = pkgInfo.pkg;
  const deps = listDependencies(pkg);
  const paths = getPaths(root);

  // --- Framework & infrastructure -------------------------------------
  const hasExpress = Boolean(deps.express);
  const ormsInstalled = {
    Prisma: Boolean(deps.prisma || deps["@prisma/client"]),
    Sequelize: Boolean(deps.sequelize),
    Mongoose: Boolean(deps.mongoose),
    TypeORM: Boolean(deps.typeorm),
  };

  // --- Conventional structure ------------------------------------------
  const modulesDirExists = fs.existsSync(paths.modulesPath);
  let modules = [];
  if (modulesDirExists) {
    modules = fs
      .readdirSync(paths.modulesPath)
      .filter((entry) => {
        const full = path.join(paths.modulesPath, entry);
        return isDirectorySafe(full) && !entry.startsWith(".");
      })
      .map((dirName) => {
        const kebab = normalizeModuleName(dirName);
        return {
          dirName,
          name: kebab,
          architecture: detectModuleArchitecture(
            path.join(paths.modulesPath, dirName),
            kebab
          ),
        };
      });
  }

  // Existing router?
  const mainRouterPath = path.join(paths.appRoutesPath, "index.js");
  const hasMainRouter = fs.existsSync(mainRouterPath);
  let routerHasMarkers = false;
  if (hasMainRouter) {
    const src = fs.readFileSync(mainRouterPath, "utf8");
    routerHasMarkers =
      src.includes("/* rakitin:routes:start */") &&
      src.includes("/* rakitin:routes:end */");
  }

  // Shared middleware inventory (what global middleware actually exists)
  const middlewaresDir = path.join(paths.sharedPath, "middlewares");
  const availableMiddlewares = fs.existsSync(middlewaresDir)
    ? fs
        .readdirSync(middlewaresDir)
        .filter((f) => f.endsWith(".middleware.js"))
        .map((f) => f.replace(".middleware.js", ""))
    : [];

  // --- Configuration ----------------------------------------------------
  const activeConfig = resolveConfigFile(root);
  const configFile = activeConfig.exists ? activeConfig.name : null;
  let parsedConfig = null;
  if (configFile && !activeConfig.isJs) {
    try {
      parsedConfig = JSON.parse(fs.readFileSync(activeConfig.path, "utf8"));
    } catch {
      parsedConfig = null;
    }
  }

  return {
    root,
    detectedAt: new Date().toISOString(),
    packageJsonError: pkgInfo.error ? pkgInfo.error.message : null,
    isNpmProject: Boolean(pkg),
    packageName: pkg?.name || null,
    nodeEngine: pkg?.engines?.node || null,
    hasExpress,
    expressVersion: deps.express || null,
    packageManager: pkg ? getPackageManager(root) : null,
    dependencies: deps,
    ormsInstalled,

    structure: {
      hasAppBase: fs.existsSync(paths.basePath),
      modulesDirExists,
      modules,
      modularCount: modules.filter((m) => m.architecture === "modular").length,
      simpleCount: modules.filter((m) => m.architecture === "simple").length,
      mixedArchitectures:
        modules.filter((m) => m.architecture === "modular").length > 0 &&
        modules.filter((m) => m.architecture === "simple").length > 0,
      hasMainRouter,
      routerPath: mainRouterPath,
      routerHasMarkers,
      availableMiddlewares,
    },

    config: {
      file: configFile ? path.join(root, configFile) : null,
      preset: parsedConfig ? parsedConfig.preset : null,
      orm: parsedConfig ? parsedConfig.orm || parsedConfig.defaultORM || null : null,
      defaultArchitecture: parsedConfig
        ? parsedConfig.defaultArchitecture || parsedConfig.arch || null
        : null,
    },
  };
}

module.exports = { detectProject, readPackageJson };
