/**
 * lib/commands/plugin.js - `rakitin plugin list|add|remove|info`.
 *
 * The config file (`.rakitinrc.json`) is the single source of truth for the
 * plugin list and every mutation goes through the safety layer
 * (`updateJsonFile`), so `--dry-run` plans instead of writing and an existing
 * file is always backed up first.
 *
 * Plugin loading errors are DATA, not failures: `list`/`info` report them in
 * `data.errors` and stay `ok: true` so a broken plugin never bricks the CLI.
 */

const path = require("path");
const logger = require("../utils/logger");
const safety = require("../safety");
const { Config } = require("../config");
const { resolveConfigFile, ensureConfigMetadata } = require("../config/files");
const { loadPlugins, resetPlugins, resolveEntry } = require("../plugins");

const ACTIONS = ["list", "add", "remove", "info"];

/** Active config file, refusing to shadow an executable `.js` config. */
function editableConfig(root) {
  const active = resolveConfigFile(root);
  if (active.exists && !active.editable) {
    throw new Error(
      `Config aktif "${active.name}" bukan JSON; edit file tersebut secara manual.`
    );
  }
  return active;
}

/**
 * Does a loaded plugin answer to `spec`? Accepts the plugin `name`, the raw
 * config entry, the resolved path, and its file basename (with/without ext).
 * @param {object} plugin
 * @param {string} spec
 * @returns {boolean}
 */
function matches(plugin, spec) {
  if (!spec) return false;
  if (plugin.name === spec || plugin.entry === spec || plugin.resolved === spec) {
    return true;
  }
  if (!plugin.resolved) return false;
  const base = path.basename(plugin.resolved);
  return base === spec || base.slice(0, base.length - path.extname(base).length) === spec;
}

/** Public shape of a loaded plugin (used by `list` and `info`). */
function describePlugin(plugin) {
  return {
    name: plugin.name,
    version: plugin.version,
    description: plugin.description,
    entry: plugin.entry,
    resolved: plugin.resolved,
    generators: [...plugin.generators],
    commands: [...plugin.commands],
    hooks: [...plugin.hooks],
  };
}

/**
 * Load plugins for the command's project root (never throws).
 *
 * The on-disk config is authoritative (this command mutates that very file,
 * so a stale `context.configValues` snapshot must not hide a same-process
 * `add`/`remove`); explicit context values are union-merged on top.
 */
function load(context) {
  const root = context?.root || process.cwd();
  let config;
  try {
    config = new Config().load(root).all();
  } catch (error) {
    // An unreadable/broken config is DATA (reported), never a crash.
    return {
      plugins: [],
      errors: [{ entry: resolveConfigFile(root).name, message: error.message }],
      registry: null,
    };
  }

  try {
    const fromContext = context?.configValues || context?.config || null;
    const contextPlugins =
      fromContext && Array.isArray(fromContext.plugins) ? fromContext.plugins : [];
    const diskPlugins = Array.isArray(config.plugins) ? config.plugins : [];
    const plugins = [...new Set([...diskPlugins, ...contextPlugins])];
    return loadPlugins({ root, config: { ...config, plugins }, logger });
  } catch (error) {
    return { plugins: [], errors: [{ entry: null, message: error.message }], registry: null };
  }
}

function requireSpec(action, spec) {
  if (typeof spec === "string" && spec.trim() !== "") return spec.trim();
  const hint =
    action === "add"
      ? "rakitin plugin add ./plugins/my-plugin.js"
      : `rakitin plugin ${action} <nama-plugin>`;
  throw new Error(`Argumen plugin wajib ada. Contoh: ${hint}`);
}

/**
 * @param {"list"|"add"|"remove"|"info"} action
 * @param {string} [spec]
 * @param {object} [context]
 * @returns {Promise<object>} Result envelope payload.
 */
async function pluginCommand(action, spec, context = {}) {
  const normalized = typeof action === "string" ? action.trim() : "";
  if (!normalized) {
    throw new Error(`Aksi plugin wajib ada. Pilihan: ${ACTIONS.join(", ")}.`);
  }
  if (!ACTIONS.includes(normalized)) {
    throw new Error(
      `Aksi plugin tidak dikenal: "${action ?? ""}". Pilihan: ${ACTIONS.join(", ")}.`
    );
  }

  const root = context?.root || process.cwd();

  if (normalized === "list") {
    const { plugins, errors } = load(context);
    const names = plugins.map(
      (plugin) => `${plugin.name}${plugin.version ? `@${plugin.version}` : ""}`
    );
    return {
      ok: true,
      created: [],
      skipped: [],
      message:
        plugins.length === 0
          ? "🔌 Tidak ada plugin terdaftar."
          : `🔌 ${plugins.length} plugin dimuat: ${names.join(", ")}${
              errors.length ? ` (${errors.length} error, lihat --json)` : ""
            }`,
      data: { plugins: plugins.map(describePlugin), errors },
    };
  }

  if (normalized === "info") {
    const name = requireSpec(normalized, spec);
    const { plugins, errors } = load(context);
    const plugin = plugins.find((entry) => matches(entry, name));
    if (!plugin) {
      throw new Error(`Plugin "${name}" tidak ditemukan.`);
    }
    return {
      ok: true,
      created: [],
      skipped: [],
      message: `🔌 ${plugin.name}${plugin.version ? `@${plugin.version}` : ""}: generators [${
        plugin.generators.join(", ") || "-"
      }], commands [${plugin.commands.join(", ") || "-"}], hooks [${
        plugin.hooks.join(", ") || "-"
      }]`,
      data: { plugin: describePlugin(plugin), errors },
    };
  }

  const entry = requireSpec(normalized, spec);
  const activeConfig = editableConfig(root);
  const configPath = activeConfig.path;
  const configName = activeConfig.name;
  const dryRun = Boolean(context.dryRun || safety.isDryRun());

  if (normalized === "add") {
    // Verify the entry resolves BEFORE mutating the config.
    let resolvedTarget;
    try {
      resolvedTarget = resolveEntry(entry, root);
    } catch {
      throw new Error(`Plugin "${entry}" tidak bisa di-resolve dari proyek ini.`);
    }

    // The same plugin reachable through a different spec string must not be
    // registered twice (the second load would collide on generator ids).
    const existing = load(context).plugins.find(
      (plugin) => plugin.resolved === resolvedTarget
    );
    if (existing) {
      return {
        ok: true,
        created: [],
        skipped: [configName],
        message: `Plugin "${entry}" sudah terdaftar sebagai "${existing.entry}".`,
        data: { action: "add", entry, resolved: resolvedTarget },
      };
    }

    const outcome = safety.updateJsonFile(
      configPath,
      (obj) => {
        const list = Array.isArray(obj.plugins) ? obj.plugins : [];
        if (list.includes(entry)) return false;
        const next = ensureConfigMetadata(obj);
        next.plugins = [...new Set([...list, entry])];
        return next;
      },
      { dryRun }
    );

    const alreadyListed = outcome.skipped === "unchanged";
    resetPlugins();
    return {
      ok: true,
      created: alreadyListed ? [] : [configName],
      skipped: alreadyListed ? [configName] : [],
      ...(dryRun ? { plan: safety.getPlan() } : {}),
      message: alreadyListed
        ? `Plugin "${entry}" sudah terdaftar di ${configName}.`
        : `Plugin "${entry}" ditambahkan ke ${configName}.`,
      data: { action: "add", entry, resolved: resolvedTarget },
    };
  }

  // remove
  const { plugins } = load(context);
  const found = plugins.find((candidate) => matches(candidate, entry));
  const targets = new Set([entry]);
  if (found) targets.add(found.entry);

  const outcome = safety.updateJsonFile(
    configPath,
    (obj) => {
      const list = Array.isArray(obj.plugins) ? obj.plugins : [];
      const nextList = list.filter((item) => !targets.has(item));
      if (nextList.length === list.length) return false;
      const next = ensureConfigMetadata(obj);
      // An explicit empty array would shadow `package.json#rakitin.plugins`
      // (config files win in Config precedence), so drop the key instead.
      if (nextList.length === 0) {
        delete next.plugins;
        return next;
      }
      next.plugins = nextList;
      return next;
    },
    { dryRun }
  );

  const removed = outcome.skipped !== "unchanged";
  resetPlugins();
  return {
    ok: true,
    created: removed ? [configName] : [],
    skipped: removed ? [] : [configName],
    ...(dryRun ? { plan: safety.getPlan() } : {}),
    message: removed
      ? `Plugin "${entry}" dihapus dari ${configName}.`
      : found
        ? `Plugin "${entry}" tidak terdaftar di ${configName} (mungkin berasal dari package.json#rakitin.plugins).`
        : `Plugin "${entry}" tidak terdaftar di ${configName}.`,
    data: { action: "remove", entry },
  };
}

module.exports = { pluginCommand };
