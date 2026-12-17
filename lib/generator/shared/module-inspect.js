/**
 * lib/generator/shared/module-inspect.js - Shared module directory/router
 * introspection used by endpoint, validation, GraphQL, WebSocket, docs and
 * test generators.
 *
 * Resolves a logical module (kebab name) to its real directory even when the
 * on-disk folder keeps a non-canonical casing/spelling (e.g. `UserProfile`),
 * preferring the canonical `app/modules/<kebab>` directory.
 */

const fs = require("fs");
const path = require("path");
const { getPaths } = require("../../constants");
const { normalizeModuleName } = require("../../naming");

function isDirectory(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function isFile(target) {
  if (!target) return false;
  try {
    return fs.statSync(target).isFile();
  } catch {
    return false;
  }
}

function readFileSafe(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/**
 * Resolve a module directory: canonical `app/modules/<kebab>` first, then any
 * sibling directory whose normalized name matches.
 * @param {string} root
 * @param {string} kebab
 * @returns {string|null} Absolute module directory or null.
 */
function resolveModuleDir(root, kebab) {
  const modulesPath = getPaths(root).modulesPath;
  const canonical = path.join(modulesPath, kebab);
  if (isDirectory(canonical)) return canonical;

  let entries;
  try {
    entries = fs.readdirSync(modulesPath, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || !entry.isDirectory()) continue;
    let normalized;
    try {
      normalized = normalizeModuleName(entry.name);
    } catch {
      continue;
    }
    if (normalized === kebab) return path.join(modulesPath, entry.name);
  }
  return null;
}

/**
 * Inspect one module's router/controller/service without executing code.
 * @param {string} root
 * @param {string} kebab
 * @returns {{
 *   dirName: string|null,
 *   dir: string|null,
 *   architecture: "modular"|"simple"|null,
 *   routerFile: string|null,
 *   controllerFile: string|null,
 *   serviceFile: string|null,
 *   routes: Array<{method: string, path: string, handler: string}>,
 *   controllerMethods: string[]
 * }}
 */
function inspectModuleRouter(root, kebab) {
  const dir = resolveModuleDir(root, kebab);
  if (!dir) {
    return {
      dirName: null,
      dir: null,
      architecture: null,
      routerFile: null,
      controllerFile: null,
      serviceFile: null,
      routes: [],
      controllerMethods: [],
    };
  }

  const dirName = path.basename(dir);
  const modularRouter = path.join(dir, "routes", `${kebab}.router.js`);
  const simpleRouter = path.join(dir, `${kebab}.router.js`);
  const modularController = path.join(dir, "controllers", `${kebab}.controller.js`);
  const simpleController = path.join(dir, `${kebab}.controller.js`);

  let architecture = null;
  if (isFile(modularRouter)) architecture = "modular";
  else if (isFile(simpleController)) architecture = "simple";

  const routerFile =
    architecture === "modular"
      ? modularRouter
      : architecture === "simple"
        ? simpleRouter
        : null;
  const controllerFile =
    architecture === "modular"
      ? modularController
      : architecture === "simple"
        ? simpleController
        : null;
  const serviceFile =
    architecture === "modular"
      ? path.join(dir, "services", `${kebab}.service.js`)
      : architecture === "simple"
        ? path.join(dir, `${kebab}.service.js`)
        : null;

  const routes = [];
  const controllerMethods = [];
  const seenMethods = new Set();
  const addMethod = (name) => {
    if (name && !seenMethods.has(name)) {
      seenMethods.add(name);
      controllerMethods.push(name);
    }
  };

  const routerSource = readFileSafe(routerFile);
  if (routerSource !== null) {
    const routePattern =
      /router\.(get|post|put|patch|delete)\s*\(\s*(['"])([^'"]+)\2\s*,\s*([^)]*)\)/g;
    let match;
    while ((match = routePattern.exec(routerSource)) !== null) {
      routes.push({
        method: match[1].toLowerCase(),
        path: match[3],
        handler: match[4].trim(),
      });
    }
    const memberPattern = /(?:\b[A-Za-z_$][\w$]*Controller|\bcontroller)\.([A-Za-z_$][\w$]*)/g;
    while ((match = memberPattern.exec(routerSource)) !== null) {
      addMethod(match[1]);
    }
  }

  const controllerSource = readFileSafe(controllerFile);
  if (controllerSource !== null) {
    const exportPattern = /^exports\.([A-Za-z_$][\w$]*)\s*=/gm;
    let match;
    while ((match = exportPattern.exec(controllerSource)) !== null) {
      addMethod(match[1]);
    }
  }

  return {
    dirName,
    dir,
    architecture,
    routerFile,
    controllerFile,
    serviceFile,
    routes,
    controllerMethods,
  };
}

module.exports = { resolveModuleDir, inspectModuleRouter };
