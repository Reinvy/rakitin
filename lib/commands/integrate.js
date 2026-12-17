/**
 * lib/commands/integrate.js - `rakitin integrate`
 * Marker-based router wiring. Idempotent: bytes outside the marker region
 * are preserved exactly, and a `--dry-run` plans without touching disk.
 */

const fs = require("fs");
const path = require("path");
const { detectProject } = require("../project/detector");
const { getPaths } = require("../constants");
const {
  buildRoutesContent,
  writeFileIfNotExistsSafe,
  overwriteWithBackup,
  isDryRun,
  ROUTES_BLOCK_START,
  ROUTES_BLOCK_END,
} = require("../safety");
const { relativePosix } = require("../utils");
const {
  buildWiringEntries,
  buildMiddlewareEntries,
  renderRouteLines,
} = require("../generator/router/wiring");

/**
 * @param {{middleware?: string[]|string, root?: string}} [options]
 * @returns {Promise<object>} result envelope payload
 */
async function integrateCommand(options = {}) {
  const root = options.root || process.cwd();
  const detected = detectProject(root);
  const p = getPaths(root);
  const routerPath = path.join(p.appRoutesPath, "index.js");
  const routerRel = relativePosix(root, routerPath);

  const middlewareList = resolveMiddlewareList(options.middleware);
  const middleware = buildMiddlewareEntries(middlewareList, { root });
  const wiring = buildWiringEntries(detected.structure.modules, {
    root,
    plannedModules: options.plannedModules,
  });

  const existing = fs.existsSync(routerPath) ? fs.readFileSync(routerPath, "utf8") : null;
  const baseData = {
    wired: wiring.entries.map((e) => e.kebab),
    middlewareApplied: middleware.entries.map((m) => m.name),
    skippedModules: wiring.skipped,
    skippedMiddleware: middleware.skipped,
    dryRun: isDryRun(),
  };
  const nextSteps = [
    isDryRun()
      ? "Jalankan ulang tanpa --dry-run untuk menulis perubahan."
      : "Pasang router ke express app: app.use('/api', require('./app/routes'));",
  ];

  if (!wiring.entries.length) {
    const hasMarkerToken =
      existing !== null &&
      (existing.includes(ROUTES_BLOCK_START) ||
        existing.includes(ROUTES_BLOCK_END) ||
        existing.includes("rakitin:routes:start") ||
        existing.includes("rakitin:routes:end"));

    if (hasMarkerToken) {
      const { content } = buildRoutesContent(existing, "");
      if (content !== existing) {
        overwriteWithBackup(routerPath, content);
        return {
          ok: true,
          created: [routerRel],
          skipped: [],
          nextSteps,
          message: "Semua modul valid sudah tidak ada; wiring modul dibersihkan.",
          data: { ...baseData, action: "cleared", wired: [], middlewareApplied: [] },
        };
      }
    }

    return {
      ok: false,
      created: [],
      skipped: [],
      message:
        "Tidak ada modul valid untuk diintegrasikan. Buat dulu: rakitin add module <name>",
      nextSteps: ["Buat modul: rakitin add module <name>"],
      data: { ...baseData, action: "noop", wired: [], middlewareApplied: [] },
    };
  }

  const routeLines = renderRouteLines(wiring.entries, middleware.entries);
  const { content, action } = buildRoutesContent(existing, routeLines);

  if (existing !== null && content === existing) {
    return {
      ok: true,
      created: [],
      skipped: [routerRel],
      nextSteps,
      message: "Router utama sudah sinkron (tidak ada perubahan).",
      data: { ...baseData, action: "unchanged" },
    };
  }

  let actionName;
  if (existing === null) {
    writeFileIfNotExistsSafe(routerPath, content);
    actionName = "created";
  } else {
    overwriteWithBackup(routerPath, content);
    actionName =
      existing.includes(ROUTES_BLOCK_START) && existing.includes(ROUTES_BLOCK_END)
        ? "markers-regenerated"
        : action === "inject"
          ? "block-injected"
          : "appended";
  }

  return {
    ok: true,
    created: [routerRel],
    skipped: [],
    nextSteps,
    data: {
      ...baseData,
      action: actionName,
    },
  };
}

/**
 * Normalize `--middleware` (csv or repeated flag) into a name list.
 * @param {string|string[]|null|undefined} mw
 * @returns {string[]}
 */
function resolveMiddlewareList(mw) {
  if (!mw) return [];
  if (Array.isArray(mw)) return mw.map((s) => String(s).trim()).filter(Boolean);
  return String(mw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

module.exports = { integrateCommand, resolveMiddlewareList };
