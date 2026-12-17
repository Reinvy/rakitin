/**
 * tests/regression/public-api.test.js
 *
 * Guards the published library surface: every `exports` subpath must map to
 * its own declaration file, the runtime export names must equal a hardcoded
 * expected list, and each expected symbol must appear in that subpath's own
 * declaration file (never a global regex over one file).
 */

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "../..");
const packageJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));

/** subpath -> { file, types, names } where `names` is the exact runtime surface. */
const SURFACE = {
  ".": {
    file: "lib/index.js",
    types: "types/index.d.ts",
    names: [
      "version",
      "bareSummary",
      "config",
      "naming",
      "safety",
      "project",
      "commands",
      "deps",
      "plugins",
    ],
  },
  "./config": {
    file: "lib/config/index.js",
    types: "types/config.d.ts",
    names: ["Config", "createConfig", "DEFAULT_CONFIG", "CONFIG_FILES", "CONFIG_KEYS", "PRESETS"],
  },
  "./naming": {
    file: "lib/naming.js",
    types: "types/naming.d.ts",
    names: [
      "toPascalCase",
      "toCamelCase",
      "toKebabCase",
      "toSnakeCase",
      "toTitleCase",
      "toConstantCase",
      "normalizeModuleName",
      "getModuleVariants",
      "toIdentifier",
      "toSafeFileName",
      "assertSafeName",
      "sanitizeFieldName",
      "toFieldIdentifier",
      "RESERVED_WORDS",
      "clearNamingCaches",
    ],
  },
  "./safety": {
    file: "lib/safety.js",
    types: "types/safety.d.ts",
    names: [
      "runtime",
      "setDryRun",
      "isDryRun",
      "setOverwrite",
      "isOverwrite",
      "beginPlan",
      "resetPlan",
      "getPlan",
      "backupPathFor",
      "writeFileIfNotExistsSafe",
      "overwriteWithBackup",
      "writeOutcome",
      "updateJsonFile",
      "mergeEnvExample",
      "buildMarkedBlock",
      "buildRoutesContent",
      "ROUTES_BLOCK_START",
      "ROUTES_BLOCK_END",
      "RESOURCE_BLOCK_START",
      "RESOURCE_BLOCK_END",
      "GRAPHQL_BLOCK_START",
      "GRAPHQL_BLOCK_END",
      "WS_BLOCK_START",
      "WS_BLOCK_END",
      "MAIN_ROUTER_HEADER",
    ],
  },
  "./utils": {
    file: "lib/utils/index.js",
    types: "types/utils.d.ts",
    names: [
      "ensureDir",
      "writeFileIfNotExists",
      "relativePosix",
      "toPascalCase",
      "toCamelCase",
      "toKebabCase",
      "toSnakeCase",
      "toTitleCase",
      "toConstantCase",
      "normalizeModuleName",
    ],
  },
  "./ui": {
    file: "lib/ui/index.js",
    types: "types/ui.d.ts",
    names: [
      "Spinner",
      "ProgressBar",
      "StepProgress",
      "createSpinner",
      "createProgressBar",
      "createStepProgress",
      "SPINNER_FRAMES",
      "CHECKMARK",
      "CROSS",
      "ARROW",
      "COLORS",
    ],
  },
  "./template": {
    file: "lib/template/index.js",
    types: "types/template.d.ts",
    names: ["TemplateEngine", "renderTemplate", "defaultEngine"],
  },
  "./template/engine": {
    file: "lib/template/engine.js",
    types: "types/template-engine.d.ts",
    names: ["TemplateEngine", "renderTemplate", "defaultEngine"],
  },
  "./ui/progress": {
    file: "lib/ui/progress.js",
    types: "types/progress.d.ts",
    names: [
      "Spinner",
      "ProgressBar",
      "StepProgress",
      "createSpinner",
      "createProgressBar",
      "createStepProgress",
      "SPINNER_FRAMES",
      "CHECKMARK",
      "CROSS",
      "ARROW",
      "COLORS",
    ],
  },
};

/** The logger subpath exports a logger INSTANCE + attached statics. */
const LOGGER_SUBPATH = "./utils/logger";
const LOGGER_TYPES = "types/logger.d.ts";
const LOGGER_NAMES = ["Logger", "LOG_LEVELS", "SYMBOLS", "COLORS"];
const LOGGER_METHODS = [
  "debug",
  "info",
  "warn",
  "error",
  "success",
  "child",
  "setLevel",
  "enableFileLogging",
  "disableFileLogging",
  "setColors",
  "setTimestamp",
];

function readTypes(relativePath) {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), "utf8");
}

describe("published export map", () => {
  test("every declared subpath resolves to a runtime file and its own types file", () => {
    const expectedTypes = {
      ...Object.fromEntries(
        Object.entries(SURFACE).map(([subpath, entry]) => [subpath, entry.types])
      ),
      [LOGGER_SUBPATH]: LOGGER_TYPES,
    };
    for (const [subpath, target] of Object.entries(packageJson.exports)) {
      expect(target.default).toBeDefined();
      expect(target.types).toBe(`./${expectedTypes[subpath]}`);
      expect(fs.existsSync(path.join(REPO_ROOT, target.default))).toBe(true);
      expect(fs.existsSync(path.join(REPO_ROOT, target.types))).toBe(true);
      if (subpath !== LOGGER_SUBPATH && !SURFACE[subpath]) {
        throw new Error(`no surface expectation for ${subpath}`);
      }
    }
    expect(Object.keys(packageJson.exports).sort()).toEqual(
      [...Object.keys(SURFACE), LOGGER_SUBPATH].sort()
    );
  });

  for (const [subpath, entry] of Object.entries(SURFACE)) {
    test(`${subpath} exports exactly the documented names`, () => {
      const runtime = require(path.join(REPO_ROOT, entry.file));
      expect(Object.keys(runtime).sort()).toEqual([...entry.names].sort());
    });
  }

  test("rakitin/utils/logger exposes the logger instance + statics", () => {
    const logger = require(path.join(REPO_ROOT, "lib/utils/logger.js"));
    for (const name of LOGGER_NAMES) {
      expect(Object.keys(logger)).toContain(name);
    }
    for (const method of LOGGER_METHODS) {
      expect(typeof logger[method]).toBe("function");
    }
  });

  test("every runtime symbol is declared in its own subpath types file", () => {
    for (const [subpath, entry] of Object.entries(SURFACE)) {
      const source = readTypes(entry.types);
      const missing = entry.names.filter(
        (name) => !new RegExp(`\\b${name}\\b`).test(source)
      );
      expect({ subpath, missing }).toEqual({ subpath, missing: [] });
    }
    const loggerSource = readTypes(LOGGER_TYPES);
    for (const name of [...LOGGER_NAMES, ...LOGGER_METHODS]) {
      expect(new RegExp(`\\b${name}\\b`).test(loggerSource)).toBe(true);
    }
    expect(loggerSource).toContain("LoggerInstance");
    expect(loggerSource).not.toContain("createLogger");
  });

  test("root types declares exactly the root namespace keys", () => {
    const source = readTypes("types/index.d.ts");
    const declared = [...source.matchAll(/^export const (\w+)\s*:/gm)].map(
      (match) => match[1]
    );
    expect(declared.sort()).toEqual([...SURFACE["."].names].sort());
  });

  test("types do not redeclare removed modules", () => {
    for (const entry of Object.values(SURFACE)) {
      const source = readTypes(entry.types);
      for (const gone of ["PathResolver", "FileValidator", "ErrorHandler"]) {
        expect(new RegExp(`\\b${gone}\\b`).test(source)).toBe(false);
      }
    }
  });

  test("package metadata matches the v3 contract", () => {
    expect(packageJson.main).toBe("lib/index.js");
    expect(packageJson.types).toBe("types/index.d.ts");
    expect(packageJson.engines.node).toBe("^22.13.0 || >=23.5.0");
    expect(Object.keys(packageJson.dependencies).sort()).toEqual([
      "ejs",
      "inquirer",
      "yargs",
    ]);
    for (const script of ["build", "build:cjs", "build:esm", "build:clean", "postinstall"]) {
      expect(packageJson.scripts[script]).toBeUndefined();
    }
    expect(fs.existsSync(path.join(REPO_ROOT, "dist"))).toBe(false);
    expect(fs.existsSync(path.join(REPO_ROOT, "index.js"))).toBe(false);
  });
});
