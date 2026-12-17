/**
 * lib/generator/router/wiring.js - The single engine that turns a module
 * inventory into main-router wiring.
 *
 * Wiring shape (uniform for BOTH architectures):
 *   const <id> = require('<relative>');
 *   router.use('/<kebab>', <id>);
 *
 * It never emits a `.get/.post(handler)` reference to a controller member,
 * which is what made the previous simple-architecture wiring crash at boot
 * (`Route.post() requires a callback function`).
 */

const fs = require("fs");
const path = require("path");
const { getPaths } = require("../../constants");
const { assertSafeName, normalizeModuleName, toIdentifier } = require("../../naming");
const { relativePosix } = require("../../utils");

const MODULAR = "modular";

/**
 * Absolute path of a module's router file.
 * @param {string} root
 * @param {string} kebab Normalized module name (router file base).
 * @param {"modular"|"simple"} architecture
 * @param {string} [dirName] Actual on-disk module directory name.
 * @returns {string}
 */
function routerFileFor(root, kebab, architecture, dirName = kebab) {
  const modulesPath = getPaths(root).modulesPath;
  return architecture === MODULAR
    ? path.join(modulesPath, dirName, "routes", `${kebab}.router.js`)
    : path.join(modulesPath, dirName, `${kebab}.router.js`);
}

/**
 * Require specifier as seen from `app/routes/index.js`.
 * @param {string} kebab
 * @param {"modular"|"simple"} architecture
 * @param {string} [dirName] Actual on-disk module directory name.
 * @returns {string}
 */
function requirePathFor(kebab, architecture, dirName = kebab) {
  return architecture === MODULAR
    ? `../modules/${dirName}/routes/${kebab}.router.js`
    : `../modules/${dirName}/${kebab}.router.js`;
}

/**
 * @param {string} kebab
 * @returns {string} JS identifier for the imported router
 */
function routerIdFor(kebab) {
  return toIdentifier(`${kebab}-router`);
}

/**
 * Build wiring entries for a module inventory, dropping (and reporting)
 * every module whose router file does not exist - a dangling require must
 * never reach the generated router.
 *
 * @param {Array<{dirName?: string, name?: string, architecture: string|null}>} modules
 * @param {{root?: string}} [options]
 * @returns {{entries: object[], skipped: Array<{name: string, reason: string}>}}
 */
function buildWiringEntries(modules = [], options = {}) {
  const root = options.root || process.cwd();
  const plannedInput = Array.isArray(options.plannedModules) ? options.plannedModules : [];
  const plannedDescriptors = [];

  for (const item of plannedInput) {
    if (!item) continue;
    if (typeof item === "string") {
      const name = normalizeModuleName(item);
      if (!name) continue;
      plannedDescriptors.push({
        name,
        dirName: item,
        architecture: options.architecture || null,
      });
    } else if (typeof item === "object") {
      const rawName = item.name || item.dirName || "";
      if (!rawName) continue;
      const name = normalizeModuleName(rawName);
      if (!name) continue;
      plannedDescriptors.push({
        name,
        dirName: item.dirName || item.name || name,
        architecture: item.architecture || options.architecture || null,
      });
    }
  }
  const plannedNames = new Set(plannedDescriptors.map((item) => item.name));

  const descriptors = [];
  const existingByName = new Map();
  for (const mod of modules || []) {
    if (!mod) continue;
    const rawName = mod.name || mod.dirName || "";
    if (!rawName) continue;
    let kebab;
    try {
      kebab = normalizeModuleName(rawName);
    } catch {
      continue;
    }
    if (!kebab) continue;
    const descriptor = {
      kebab,
      dirName: mod.dirName || mod.name || kebab,
      architecture: mod.architecture || null,
    };
    descriptors.push(descriptor);
    if (!existingByName.has(kebab)) existingByName.set(kebab, descriptor);
  }
  for (const planned of plannedDescriptors) {
    const existing = existingByName.get(planned.name);
    if (existing) {
      if (!existing.architecture && planned.architecture) {
        existing.architecture = planned.architecture;
      }
      continue;
    }
    const descriptor = {
      kebab: planned.name,
      dirName: planned.dirName,
      architecture: planned.architecture,
    };
    descriptors.push(descriptor);
    existingByName.set(planned.name, descriptor);
  }

  const entries = [];
  const skipped = [];
  const seenNames = new Set();
  const seenIds = new Set();

  for (const mod of descriptors) {
    const kebab = mod.kebab;

    if (seenNames.has(kebab)) {
      skipped.push({ name: kebab, reason: "modul duplikat dengan nama sama" });
      continue;
    }
    seenNames.add(kebab);

    if (!mod.architecture) {
      skipped.push({ name: kebab, reason: "arsitektur modul tidak dikenali" });
      continue;
    }

    const dirName = mod.dirName || kebab;
    const routerFile = routerFileFor(root, kebab, mod.architecture, dirName);
    if (!plannedNames.has(kebab) && !fs.existsSync(routerFile)) {
      skipped.push({
        name: kebab,
        reason: `file router tidak ditemukan: ${relativePosix(root, routerFile)}`,
      });
      continue;
    }

    const id = routerIdFor(kebab);
    if (seenIds.has(id)) {
      skipped.push({ name: kebab, reason: `identifier router duplikat: ${id}` });
      continue;
    }
    seenIds.add(id);

    entries.push({
      kebab,
      architecture: mod.architecture,
      id,
      mountPath: `/${kebab}`,
      routerFile,
      relRequireFromRoutes: requirePathFor(kebab, mod.architecture, dirName),
    });
  }

  return { entries, skipped };
}

/**
 * Build middleware entries for names that actually exist on disk.
 * @param {string[]} names
 * @param {{root?: string}} [options]
 * @returns {{entries: Array<{id: string, name: string, relRequireFromRoutes: string}>, skipped: Array<{name: string, reason: string}>}}
 */
function buildMiddlewareEntries(names = [], options = {}) {
  const root = options.root || process.cwd();
  const sharedPath = getPaths(root).sharedPath;
  const entries = [];
  const skipped = [];
  const seenNames = new Set();
  const seenIds = new Set();

  for (const raw of names) {
    const name = assertSafeName("middleware", raw);
    if (seenNames.has(name)) {
      skipped.push({ name, reason: "middleware duplikat" });
      continue;
    }
    seenNames.add(name);
    const filePath = path.join(sharedPath, "middlewares", `${name}.middleware.js`);
    if (!fs.existsSync(filePath)) {
      skipped.push({
        name,
        reason: `middleware tidak ditemukan: ${relativePosix(root, filePath)}`,
      });
      continue;
    }
    const id = toIdentifier(`${name}-middleware`);
    if (seenIds.has(id)) {
      skipped.push({ name, reason: `identifier middleware duplikat: ${id}` });
      continue;
    }
    seenIds.add(id);
    entries.push({
      id,
      name,
      relRequireFromRoutes: `../shared/middlewares/${name}.middleware.js`,
    });
  }

  return { entries, skipped };
}

/**
 * Render the marked-region body for `app/routes/index.js`.
 * @param {object[]} entries from buildWiringEntries
 * @param {Array<{id: string, relRequireFromRoutes: string}>} [middleware] from buildMiddlewareEntries
 * @returns {string}
 */
function renderRouteLines(entries = [], middleware = []) {
  if (!entries.length) return "";

  const middlewareIds = middleware.map((m) => m.id);
  const lines = [
    ...middleware.map((m) => `const ${m.id} = require('${m.relRequireFromRoutes}');`),
    ...entries.map((e) => `const ${e.id} = require('${e.relRequireFromRoutes}');`),
    "",
    ...entries.map(
      (e) => `router.use('${e.mountPath}', ${[...middlewareIds, e.id].join(", ")});`
    ),
  ];
  return lines.join("\n");
}

module.exports = {
  routerFileFor,
  requirePathFor,
  routerIdFor,
  buildWiringEntries,
  buildMiddlewareEntries,
  renderRouteLines,
};
