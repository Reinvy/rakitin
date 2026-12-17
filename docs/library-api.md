# rakitin Library API Reference (v3)

Programmatic API for `rakitin` v3: the same building blocks the CLI uses.
Every subpath ships TypeScript declarations and is reachable through the
package `exports` map. Deep imports such as `rakitin/lib/...` are not public
API and are blocked by `exports`.

Related docs: [CLI reference](./cli-reference.md) ·
[Configuration](./configuration.md) · [Plugin authoring](./plugin-authoring.md) ·
[Architecture](./architecture.md) · [Integration tiers](./integration-tiers.md).

---

## 1. Scope and import rules

- **Runtime**: Node.js `^22.13.0 || >=23.5.0`.
- **Module format**: CommonJS-only package (`main: lib/index.js`). There is no
  ESM build and no build step.
- **Import styles**:
  - CommonJS: `const { naming } = require("rakitin");` and
    `const naming = require("rakitin/naming");`.
  - ESM: use **default imports** through CJS interop, e.g.
    `import naming from "rakitin/naming";`. Do not rely on synthetic ESM
    named-export lexing; the `exports` map declares `types` + `default` only.
- **Types**: each subpath has a `types` condition pointing at `types/*.d.ts`.
  The root `types/index.d.ts` also re-exports shared interfaces from
  `types/internal.d.ts` (see §11).

| Package subpath | Implementation (internal) | Type declarations | Headline exports |
| --- | --- | --- | --- |
| `rakitin` | `lib/index.js` | `types/index.d.ts` | `version`, `bareSummary`, namespaces `config`, `naming`, `safety`, `project`, `commands`, `deps`, `plugins` |
| `rakitin/config` | `lib/config/index.js` | `types/config.d.ts` | `Config`, `createConfig`, `DEFAULT_CONFIG`, `CONFIG_FILES`, `CONFIG_KEYS`, `PRESETS` |
| `rakitin/naming` | `lib/naming.js` | `types/naming.d.ts` | case converters, `normalizeModuleName`, `getModuleVariants`, `toIdentifier`, `toSafeFileName`, `assertSafeName`, `sanitizeFieldName`, `toFieldIdentifier`, `RESERVED_WORDS`, `clearNamingCaches` |
| `rakitin/safety` | `lib/safety.js` | `types/safety.d.ts` | runtime/plan API, write helpers, JSON/env helpers, marker builders/constants, `backupPathFor` |
| `rakitin/utils` | `lib/utils.js` | `types/utils.d.ts` | `ensureDir`, `writeFileIfNotExists`, `relativePosix`, six case converters, `normalizeModuleName` |
| `rakitin/utils/logger` | `lib/utils/logger.js` | `types/logger.d.ts` | default logger, `Logger`, `LOG_LEVELS`, `SYMBOLS`, `COLORS` |
| `rakitin/ui` | `lib/ui/index.js` → `lib/ui/progress.js` | `types/ui.d.ts` | `Spinner`, `ProgressBar`, `StepProgress`, factories, UI constants |
| `rakitin/ui/progress` | `lib/ui/progress.js` | `types/progress.d.ts` | same core progress primitives |
| `rakitin/template` | `lib/template/index.js` → `lib/template/engine.js` | `types/template.d.ts` | `TemplateEngine`, `renderTemplate`, `defaultEngine` |
| `rakitin/template/engine` | `lib/template/engine.js` | `types/template-engine.d.ts` | `TemplateEngine`, `renderTemplate`, `defaultEngine` |

## 2. Root entry `rakitin`

```js
const rakitin = require("rakitin");
// {
//   version, bareSummary, config, naming, safety,
//   project, commands, deps, plugins
// }
```

- **`version: string`** — the package version from `package.json` (`3.0.0` for
  this release).
- **`bareSummary(context?: Partial<RakitinContext>): ResultEnvelope`** — builds
  the non-interactive summary used by bare `rakitin`. It is introspection-only
  (never writes, never prompts, never spawns). Returns:
  `{ ok: true, created: [], skipped: [], message: "<human summary>", data: { summary }, nextSteps: [...] }`.
  `context` may supply `root`, `configValues`/`config`, and resolved flags;
  `root` defaults to `process.cwd()`. The `summary` shape matches `rakitin info`
  (package/Express/ORM/modules/config/router/middlewares/plugins/errors).
- **Namespaces** — `config`, `naming`, and `safety` are the exact same objects
  returned by `require("rakitin/config")`, `require("rakitin/naming")`, and
  `require("rakitin/safety")`. `project`, `commands`, `deps`, and `plugins`
  have no dedicated subpath and are documented in §10.

```js
// CommonJS
const { naming, safety, version } = require("rakitin");
console.log(version, naming.toIdentifier("user-profile")); // "3.0.0 userProfile"
```

```js
// ESM default-import interop
import rakitin from "rakitin";
import naming from "rakitin/naming";
console.log(rakitin.version, typeof naming.assertSafeName); // "3.0.0" "function"
```

## 3. `rakitin/config`

```js
const {
  Config,
  createConfig,
  DEFAULT_CONFIG,
  CONFIG_FILES,
  CONFIG_KEYS,
  PRESETS,
} = require("rakitin/config");
```

### 3.1 `Config` class

```ts
class Config {
  constructor(initialConfig?: Partial<RakitinConfig>);
  load(root?: string): this;
  reload(root?: string): this;
  reset(): this;
  get<T = unknown>(key: string, defaultValue?: T): T;
  set(key: string, value: unknown): this;
  has(key: string): boolean;
  hasExplicit(key: string): boolean;
  explicitKeys(): string[];
  all(): RakitinConfig & Record<string, unknown>;
  toJSON(): RakitinConfig & Record<string, unknown>;
  getSources(): ConfigSource[];
  child(prefix: string): Config;
  validate(schema: Record<string, ConfigSchemaRule>): { valid: boolean; errors: string[] };
}
```

- **`new Config(initialConfig?)`** — starts from `DEFAULT_CONFIG`; any keys in
  `initialConfig` are merged and marked explicit with source `"initial"`.
- **`load(root = process.cwd())`** — loads sources in precedence order:
  1. `package.json#rakitin` (source `"package.json"`; parse errors are ignored
     for discovery and only logged at debug level),
  2. the first existing config file in `CONFIG_FILES` (source is the file
     name): JSON is parsed with `JSON.parse`, so comments/JSONC are rejected
     with an error ending `Komentar tidak didukung - hapus komentar lalu coba lagi.`;
     `.js` configs are `require()`d (cache cleared first), unwrapped from
     `default`, called if they export a function (receiving the current config),
     and merged when they yield an object,
  3. `RAKITIN_*` environment variables (source `"environment"`, highest
     priority).
  Returns `this`. Calling `load()` again on an already-loaded instance logs a
  warning and returns `this` without reloading; use `reload()`.
- **`reload(root?)`** — resets all state and calls `load(root)`; returns `this`.
- **`reset()`** — restores defaults, clears sources/explicit keys, marks
  unloaded; returns `this`. Does not read disk.
- **`get(key, defaultValue?)`** — dot-path lookup (`"database.host"`); returns
  `defaultValue` when the path is missing or hits `null`/`undefined`.
- **`set(key, value)`** — dot-path write (creates intermediate objects as
  needed), appends a `"runtime"` source entry, returns `this`. Does not add the
  key to `explicitKeys()` / `hasExplicit()`.
- **`has(key)`** — true only for an own, non-null/undefined dot-path value.
- **`hasExplicit(key)`** — checks whether the top-level segment of `key` came
  from a real source (initial config, package.json, config file, or env).
  Values coming only from `DEFAULT_CONFIG` return `false`, which distinguishes
  "user asked for `false`" from "default is `false`".
- **`explicitKeys()`** — array of explicit top-level keys.
- **`all()` / `toJSON()`** — deep JSON clone of the resolved config.
- **`getSources()`** — copy of `{ source, timestamp }[]` in load order.
- **`child(prefix)`** — returns a new `Config` whose resolved data is the
  subtree at `prefix` (sources/explicit keys/loaded flag copied). The subtree
  is not re-merged with `DEFAULT_CONFIG`.
- **`validate(schema)`** — validates resolved keys against
  `{ [key]: { required?, type?, enum? } }`. `type` is compared to `typeof` (or
  `"array"` for arrays); returns `{ valid, errors }` and never throws.

```js
const { Config } = require("rakitin/config");

const config = new Config().load(process.cwd());
config.get("orm");             // resolved ORM or undefined
config.hasExplicit("preset");  // true when package/rc/env supplied it
config.validate({ version: { required: true, type: "number" } });
```

### 3.2 Constants and factory

- **`createConfig(initialConfig?)`** — `new Config(initialConfig)`.
- **`DEFAULT_CONFIG`**:
  `{ version: 3, preset: null, arch: null, orm: null, packageManager: null, autoIntegrateRouter: true, generateValidationLayer: false, generateTestFiles: false, plugins: [] }`.
- **`CONFIG_FILES`** — `[".rakitinrc.json", ".rakitinrc", "rakitin.config.json", "rakitin.config.js"]`
  in priority order (first existing wins).
- **`CONFIG_KEYS`** — `["version", "preset", "arch", "orm", "packageManager", "autoIntegrateRouter", "generateValidationLayer", "generateTestFiles", "plugins"]`.
- **`PRESETS`** — `["basic", "intermediate", "advanced"]`.

File discovery, schema fields, env parsing, and `rakitin config` behavior are
documented in [configuration.md](./configuration.md).

## 4. `rakitin/naming`

Single source of truth for generated names and identifiers.

```js
const naming = require("rakitin/naming");
```

| Export | Behavior |
| --- | --- |
| `toPascalCase(str)` | `"user-profile"` → `"UserProfile"`. Non-string/empty → `""`. |
| `toCamelCase(str)` | `"user-profile"` / `"UserProfile"` → `"userProfile"`. Non-string/empty → `""`. |
| `toKebabCase(str)` | Camel boundaries, spaces, and underscores → hyphens, lowercased (`"User Profile"` → `"user-profile"`). Non-string/empty → `""`. |
| `toSnakeCase(str)` | Camel boundaries → underscores; hyphens/whitespace → underscores; lowercased. Non-string/empty → `""`. |
| `toTitleCase(str)` | Lowercased, `_-` → spaces, each word capitalized. Non-string/empty → `""`. |
| `toConstantCase(str)` | Camel boundaries → underscores; hyphens/whitespace → underscores; uppercase. Non-string/empty → `""`. |
| `normalizeModuleName(moduleName)` | Trims and normalizes to kebab-case; cached (FIFO, max 200). **Throws** `Nama modul harus berupa string yang tidak kosong` for non-string/blank input. |
| `getModuleVariants(moduleName)` | Returns `{ raw, kebab, pascal, camel, snake, constant, identifier }`. `kebab = normalizeModuleName`; `camel = toIdentifier(raw, { casing: "camel" })`; `pascal`/`constant` use `toIdentifier` with that casing; `snake = toSnakeCase(kebab)`; `identifier = camel`. |
| `toIdentifier(str, options?)` | Turns arbitrary text into a valid JS identifier. `options.casing` is `"camel"` (default), `"pascal"`, or `"constant"`. Strips `[^A-Za-z0-9_$]`, returns `"_"` when nothing survives, prefixes `_` on digit-leading results, appends `_` to reserved words. Does not throw. |
| `toSafeFileName(str)` | Lowercases, trims, replaces runs outside `[a-z0-9_.-]` with `-`, collapses `--`, trims leading/trailing `[-_.]` and trailing dots. Non-string → `""`; may return `""`. |
| `assertSafeName(kind, raw)` | Validates and normalizes a user name for `kind` ∈ `module`, `middleware`, `config`, `util`, `resource`, `validator`, `plugin`. **Throws** on blank/non-string, forbidden characters `[\\/<>:"|?*]`, control chars U+0000–U+001F, `.` / `..` / leading-dot segments, or a result not matching `^[a-z0-9]+(?:-[a-z0-9]+)*$`. Returns kebab-case. |
| `sanitizeFieldName(raw)` | **Throws** `Nama field tidak valid: "<raw>"` for non-string/blank; otherwise returns `toIdentifier(raw.trim())`. |
| `toFieldIdentifier(raw)` | Permissive query/body key sanitizer: rejects `__proto__`, `prototype`, and `constructor`; strips everything outside `[A-Za-z0-9_$]`; **throws** `Nama field tidak valid: "<raw>"` when nothing remains. |
| `RESERVED_WORDS` | `Set<string>` of JavaScript keywords/future reserved words (including `await`, `async`, `let`, `static`, etc.). |
| `clearNamingCaches()` | Clears the `normalizeModuleName` cache. |

```js
naming.assertSafeName("module", "User_Profile"); // "user-profile"
naming.toIdentifier("2fa code");                 // "_2faCode"
naming.toIdentifier("class", { casing: "pascal" }); // "Class_"
```

## 5. `rakitin/safety`

Every write helper is process-global and plan-aware.

```js
const safety = require("rakitin/safety");
```

### 5.1 Runtime and plan API

```ts
const runtime: { dryRun: boolean; overwrite: boolean; plan: PlanEntry[] };
function setDryRun(enabled: boolean): void;
function isDryRun(): boolean;
function setOverwrite(enabled: boolean): void;
function isOverwrite(): boolean;
function beginPlan(): void;
function resetPlan(): void;
function getPlan(): PlanEntry[];
```

- `runtime` is one module-level object shared by all callers; it is not
  request-scoped.
- `setDryRun(true)` enters dry-run; `setDryRun(false)` clears the plan but
  **does not** clear `overwrite`.
- `beginPlan()` clears the plan and sets `dryRun = true`.
- `resetPlan()` clears the plan and sets **both** `dryRun = false` and
  `overwrite = false`. Use it in a `finally` block.
- `getPlan()` returns shallow copies of `{ op, path, backup? }` entries.
  `op` is `"create" | "overwrite" | "mkdir" | "install"`. Paths are recorded
  exactly as passed to the helper (the CLI passes absolute paths).
- `setOverwrite` / `isOverwrite` control whether
  `writeFileIfNotExistsSafe` rewrites existing files via
  `overwriteWithBackup`.

### 5.2 Write helpers and verdict shapes

```ts
interface WriteVerdict {
  written: boolean;
  skipped: "exists" | null;
  backedUp?: boolean;
  backupPath?: string | null;
}
interface OverwriteVerdict {
  written: boolean;
  backedUp: boolean;
  backupPath: string | null;
}
interface JsonUpdateVerdict extends OverwriteVerdict {
  skipped: "unchanged" | null;
  value: Record<string, unknown>;
}
interface EnvMergeVerdict {
  written: boolean;
  skipped: "marker-exists" | null;
  path: string;
}
```

- **`writeFileIfNotExistsSafe(filePath, content?, overrides?)`** —
  `overrides` accepts `{ dryRun?, overwrite? }` (default: current runtime).
  - File absent: in dry-run records `{ op: "create", path: filePath }` and
    returns `{ written: false, skipped: null }`; otherwise creates parent
    directories and writes, returning `{ written: true, skipped: null }`.
  - File exists, overwrite off: returns `{ written: false, skipped: "exists" }`
    without recording a plan entry.
  - File exists, overwrite on: delegates to `overwriteWithBackup` and returns
    `{ written, skipped: null, backedUp, backupPath }` (dry-run still plans
    with `written: false`).
- **`overwriteWithBackup(filePath, content, overrides?)`** — in dry-run, adds
  `{ op: "overwrite", path, backup: backupPathFor(filePath) }` for an existing
  file or `{ op: "create", path }` for an absent one, and returns
  `{ written: false, backedUp: false, backupPath: null }`. On disk: existing
  files are copied to the first free backup path, then rewritten
  (`{ written: true, backedUp: true, backupPath }`); absent files are created
  (`{ written: true, backedUp: false, backupPath: null }`).
- **`writeOutcome(result)`** — returns `"skipped"` when `result.skipped` is
  truthy (`"exists"`, `"marker-exists"`, or `"unchanged"`), otherwise
  `"created"`.
- **`backupPathFor(filePath)`** — first free name from `<file>.bak`,
  `<file>.bak.1`, `<file>.bak.2`, …; an existing backup is never clobbered.
- **`updateJsonFile(filePath, mutator, overrides?)`** — the sanctioned JSON
  mutator. Reads and parses existing JSON (invalid JSON throws with the
  parse error as `cause`; non-object/array contents throw). Calls
  `mutator(currentObject)`. Returning `false`, `null`, or `undefined` means
  "unchanged" and returns
  `{ written: false, skipped: "unchanged", backedUp: false, backupPath: null, value: current }`.
  Otherwise serializes with `JSON.stringify(next, null, 2) + "\n"` through
  `overwriteWithBackup` and returns
  `{ written, skipped: null, backedUp, backupPath, value: next }` (in dry-run
  the write is planned, `written: false`).
- **`mergeEnvExample(root, marker, content, overrides?)`** — targets
  `<root>/.env.example` and uses the marker line `# <marker>`. If an existing
  file has a trimmed line equal to the marker, returns
  `{ written: false, skipped: "marker-exists", path }`. Otherwise appends
  `# <marker>\n<content>\n` (with one blank line before it when the file is
  non-empty) via `overwriteWithBackup`, returning
  `{ written, skipped: null, path }`.

### 5.3 Marker builders, marker constants, and `buildRoutesContent`

- **`buildMarkedBlock({ existing, startToken, endToken, inner?, header?, eofFallback?, commentPrefix? })`**
  is pure (no I/O) and returns `{ content, action }` where `action` is
  `"create" | "inject" | "append"`:
  - `existing === null` → `header + marked region + eofFallback`, action `create`.
  - Exactly one ordered pair of start/end tokens → replaces only the region
    between them (preserving bytes outside), action `inject`.
  - Any other token count/order → throws `Marker rakitin tidak valid: ...`.
  - Zero tokens and a `module.exports` anchor → inserts the marked region before
    the last `module.exports`, action `inject`; zero tokens without an anchor →
    appends the region, action `append`.
  The region includes two notice lines prefixed by `commentPrefix`
  (default `"//"`).
- **`buildRoutesContent(existing, routeLines)`** — marker builder preset for
  `app/routes/index.js`: uses `ROUTES_BLOCK_START`/`ROUTES_BLOCK_END`,
  `MAIN_ROUTER_HEADER` as `header`, empty `routeLines` as `inner`, and
  `"\nmodule.exports = router;\n"` as `eofFallback`. Returns
  `{ content, action }`.
- **Marker constants**:

| Constant | Value |
| --- | --- |
| `ROUTES_BLOCK_START` / `ROUTES_BLOCK_END` | `/* rakitin:routes:start */` / `/* rakitin:routes:end */` |
| `RESOURCE_BLOCK_START` / `RESOURCE_BLOCK_END` | `// rakitin:resources:start` / `// rakitin:resources:end` |
| `GRAPHQL_BLOCK_START` / `GRAPHQL_BLOCK_END` | `# rakitin:graphql:start` / `# rakitin:graphql:end` |
| `WS_BLOCK_START` / `WS_BLOCK_END` | `// rakitin:ws:start` / `// rakitin:ws:end` |
| `MAIN_ROUTER_HEADER` | `const express = require('express');\nconst router = express.Router();\n` |

### 5.4 Dry-run example (process-global state reset in `finally`)

```js
const fs = require("node:fs");
const path = require("node:path");
const safety = require("rakitin/safety");

const target = path.join(process.cwd(), "generated-example.js");

try {
  safety.beginPlan();
  safety.writeFileIfNotExistsSafe(target, "module.exports = {};\n");
  console.log(safety.getPlan());        // [{ op: "create", path: target }]
  console.log(fs.existsSync(target));   // false — nothing was written
} finally {
  safety.resetPlan();                   // clears dryRun + overwrite + plan
}

safety.writeFileIfNotExistsSafe(target, "module.exports = {};\n");
console.log(fs.existsSync(target));     // true — real write after reset
```

Dry-run/overwrite state is process-wide. Always reset it in `finally`; nested
or concurrent callers must coordinate because there is one `runtime` object.

## 6. `rakitin/utils`

```js
const utils = require("rakitin/utils");
// ensureDir, writeFileIfNotExists, relativePosix,
// toPascalCase, toCamelCase, toKebabCase, toSnakeCase, toTitleCase,
// toConstantCase, normalizeModuleName
```

- **`ensureDir(dir)`** — dry-run aware: in plan mode a missing directory records
  `{ op: "mkdir", path: dir }` and returns without creating it; otherwise calls
  `fs.mkdirSync(dir, { recursive: true })`. Returns `undefined`.
- **`writeFileIfNotExists(filePath, content = "")`** — plan-aware delegate to
  `safety.writeFileIfNotExistsSafe` (no per-call overrides; honors current
  runtime dry-run/overwrite state). Returns `result.written || result.skipped === null`:
  `true` for a real create or a planned create in dry-run, `false` when an
  existing file is skipped.
- **`relativePosix(root, target)`** — resolves `target` against `root` and
  returns `path.relative(root, resolved)` with `/` separators (the shape used
  by `created[]` / `skipped[]`).
- **Naming re-exports** — the six case converters (`toPascalCase`,
  `toCamelCase`, `toKebabCase`, `toSnakeCase`, `toTitleCase`,
  `toConstantCase`) and `normalizeModuleName` only. This module does **not**
  re-export the full naming API (`assertSafeName`, `toIdentifier`,
  `getModuleVariants`, etc.); import `rakitin/naming` for those.

## 7. `rakitin/utils/logger`

```js
const logger = require("rakitin/utils/logger");
const { Logger, LOG_LEVELS, SYMBOLS, COLORS } = logger;
```

The default export is a shared `Logger` singleton (with `Logger`,
`LOG_LEVELS`, `SYMBOLS`, and `COLORS` attached as properties). This is the
**only** module under `lib/**` allowed to write to the console (enforced by the
ESLint `no-console` rule); everything else logs through it.

- **`Logger` constructor options** (`LoggerOptions`):
  `level` (`LogLevel | number`, default `LOG_LEVELS.INFO`), `enableColors`
  (`true`), `enableTimestamp` (`true`), `enableFileLogging` (`false`),
  `logFilePath` (`"logs/rakitin.log"`), `prefix` (`"[rakitin]"`).
- **`LOG_LEVELS`**: `{ DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3, SILENT: 4 }`.
  `shouldLog(level)` returns `level >= config.level`; `success()` uses the
  `INFO` threshold.
- **`SYMBOLS`** and **`COLORS`**: ANSI symbol/color maps used by
  `formatMessage` and `applyColor`.
- **Methods**:
  - `debug(...args)`, `info(...args)`, `warn(...args)`, `error(...args)`,
    `success(...args)` — format and write to stdout/stderr according to level
    and also append to the log file when file logging is enabled.
  - `shouldLog(level)`, `getTimestamp()`, `applyColor(message, color)`,
    `formatMessage(level, message, { prefix? })`, `writeToFile(message)`.
  - `child(childPrefix)` — new `Logger` inheriting config with prefix
    `${prefix}${childPrefix}:`.
  - `setLevel(level)` — accepts a case-insensitive level name (unknown names
    fall back to `INFO`) or a numeric level.
  - `enableFileLogging(filePath?)` / `disableFileLogging()` — file appends are
    synchronous (`appendFileSync`), create the log directory, and swallow
    write errors after a `console.warn` inside the logger.
  - `setColors(enabled)`, `setTimestamp(enabled)`.
  - `static getInstance(name = "default", config = {})` — cached logger keyed
    by `${name}:${JSON.stringify(config)}`; `static clearInstances()` clears
    that cache.
- **Lifecycle**: the default logger is process-wide and mutable (e.g.
  `enableJsonMode()` sets it to `silent`). File logging and level changes are
  not isolated per command; restore/configure explicitly in long-lived
  processes.

## 8. `rakitin/ui` and `rakitin/ui/progress`

Both subpaths export the same core primitives from `lib/ui/progress.js`:

```js
const {
  Spinner, ProgressBar, StepProgress,
  createSpinner, createProgressBar, createStepProgress,
  SPINNER_FRAMES, CHECKMARK, CROSS, ARROW, COLORS,
} = require("rakitin/ui");
```

### 8.1 `Spinner`

Options: string shorthand for message or `{ message?, text?, color? = "cyan", frames? = SPINNER_FRAMES, interval? = 80 }`.
Fields: `message`, `color`, `frames`, `interval`; `text` getter/setter aliases
`message`. Methods: `start(message?)`, `stop(finalMessage?, success = true)`,
`succeed(message?)`, `fail(message?)`, `warn(message?)`, `info(message?)`,
`setMessage(message)`, `setColor(color)`, `isSpinning()`. All mutators return
`this`. `start()` writes ANSI frames to `process.stdout` on a `setInterval`
timer; `stop()` clears the timer and line, optionally printing a `✓`/`✗`
result line; `warn`/`info`/`succeed`/`fail` are no-ops when not spinning.

### 8.2 `ProgressBar`

Options/fields: `total = 100`, `current = 0`, `width = 40`,
`showPercentage = true`, `showLabel = true`, `label = ""`, `prefix = ""`,
`suffix = ""`, `color = "cyan"`, `completeColor = "green"`. Methods:
`toString()` (bar `[████░░]`, percentage when `showPercentage`, label when
non-empty, plus prefix/suffix), `render()` (writes `\r` + string),
`update(current, label?)` (clamps `current` to `0..total`), `increment(amount = 1, label?)`,
`complete(message = "Done")` (sets current to total, renders, prints a newline
and optional `✓ message`), `reset()` (current 0, label empty, clears line).
Note: `showLabel` is stored but current rendering appends the label whenever
it is non-empty.

### 8.3 `StepProgress`

Constructor: `new StepProgress(steps: string[] = [], options = {})` with
options `showNumbers = true`, `showIcons = true`, `indentation = 2`.
Fields: `steps` array of `{ id, name, status, message }` where `status` is
`"pending" | "active" | "complete" | "error"`, plus `currentStepIndex`,
`showNumbers`, `showIcons`, `indentation`. Methods: `start(stepId: number | string, message?)`
(marks previous step complete, sets target active, logs a warning and returns
`this` if the step is not found), `complete(message?)`, `error(message?)`,
`reset()`, `getCurrentStep()` (`StepProgressStep | null`), `getSteps()` (copy),
`isComplete()` (all steps complete).

### 8.4 Factories and terminal caveats

`createSpinner(options?)`, `createProgressBar(options?)`, and
`createStepProgress(steps?, options?)` return fresh instances. Constants:
`SPINNER_FRAMES` (`["⠋", …]`), `CHECKMARK` (`"✓"`), `CROSS` (`"✗"`),
`ARROW` (`"→"`), and `COLORS` (ANSI colors).

All three classes write directly to `process.stdout` with ANSI escape codes
(`\r`, cursor movement, colors) and do not check TTY/JSON mode themselves.
Avoid them in non-TTY/CI or `--json` output, or wrap with the command layer's
`withSpinner` (which skips in non-TTY/JSON/Jest). Always stop spinners in a
`finally` block so timers do not keep the process alive or interleave output.

## 9. `rakitin/template` and `rakitin/template/engine`

Both subpaths export the same engine:

```js
const { TemplateEngine, renderTemplate, defaultEngine } = require("rakitin/template");
```

- **`new TemplateEngine({ enableCache = true, locals = {}, ejsOptions = {} })`** —
  `maxCacheSize` is `200` (FIFO eviction); `cacheSize` is a getter.
- **`render(template, data = {})`** — compiles and renders an EJS template
  string synchronously; merges `{ ...locals, ...data }` (call data wins).
  Compiled templates are cached by source string when `enableCache` is true.
- **`renderFile(filePath, data = {})`** — throws
  `Template tidak ditemukan: <filePath>` when missing. Compiles with the
  file's `filename` option so EJS `include()` resolves relative includes;
  compiled functions are cached by the provided file path + `mtimeMs` in the
  same 200-entry cache regardless of `enableCache`. Render errors are wrapped
  as `Gagal merender template "<filePath>": <message>` with `cause`.
- **`clearCache()`** — clears compiled template cache (string and file entries).
- **`renderTemplate(template, data = {})`** — one-shot render using the shared
  `defaultEngine`.
- **`defaultEngine`** — shared `TemplateEngine` instance with default options.

Templates use standard EJS syntax (`<%= %>`, `<%- %>`, `<% %>`). Rendering
compiles and evaluates the template source; it does **not** require or execute
generated project files. Treat templates as code (only render trusted
templates).

## 10. Root namespaces

These namespaces are exposed from `require("rakitin")` (no separate subpath in
the `exports` map).

### 10.1 `project`

- **`detectProject(root = process.cwd()): DetectedProject`** — read-only
  detect-first snapshot. Reads `package.json` and filesystem under `root`
  without installing or executing anything. Detects Express/ORM dependencies,
  lockfile package manager, modules (`app/modules/<dir>`) with architecture
  (`routes/<kebab>.router.js` → `"modular"`, `<kebab>.controller.js` →
  `"simple"`, else `null`), main router and marker presence
  (`app/routes/index.js`), and available middlewares
  (`app/shared/middlewares/*.middleware.js`). Malformed package JSON is
  reported in `packageJsonError`; config-file parsing/JSON errors are exposed
  as `null` config fields. Full shape is `DetectedProject` in §11.
- **`readPackageJson(root)`** — parses `<root>/package.json`; returns the
  object or `null` when missing/unparseable. Never throws.

### 10.2 `commands`

Every export of `lib/commands/index.js` (all return `ResultEnvelope` or
`Promise<ResultEnvelope>` unless noted):

| Export | Signature / behavior |
| --- | --- |
| `initCommand(context?)` | `Promise<ResultEnvelope>` — write `.rakitinrc.json` + base router/ORM scaffolding; `context.express`, `force`, flags honored. |
| `addCommand(thing, name, context?)` | `Promise<ResultEnvelope>` — dispatch `module`, `middleware`, `util`, `config`, `endpoint`, `validation`, `docs`, `test`, `graphql`, `websocket`, or a plugin generator id. Throws on unknown thing/missing required input; prompts only for `module`/`middleware` when the name is missing and `yes` is not set. |
| `integrateCommand(options?)` | `Promise<ResultEnvelope>` — `options: { middleware?: string \| string[] \| null, root?: string, plannedModules?: unknown[] }`; marker-based main-router wiring. |
| `recipeCommand(name, context?)` | `Promise<ResultEnvelope>` — `auth`, `swagger`, `test`, or `docker`; throws `Recipe tidak dikenal: ...` otherwise. |
| `configCommand(argv, context?)` | `Promise<ResultEnvelope>` — `argv` accepts `{ action?, key?, value?, _? }` (`list` default, `get`, `set`); throws on unknown action/key or invalid value. |
| `infoCommand(context?)` | `ResultEnvelope` — read-only project summary; logs human lines via logger unless JSON mode. |
| `bareSummary(context?)` | `ResultEnvelope` — same function as root `bareSummary`. |
| `doctorCommand(context?)` | `Promise<ResultEnvelope>` — health checks; sets `process.exitCode = 1` when `summary.fail > 0` and returns `ok: false` (does not throw). |
| `listCommand(context?)` | `ResultEnvelope` — generator catalog derived from live registries. |
| `pluginCommand(action, spec, context?)` | `Promise<ResultEnvelope>` — `list`, `add`, `remove`, `info`; plugin load errors are reported in `data.errors` with `ok: true` where applicable; invalid action/spec throws. |
| `buildContext(argv?)` | `RakitinContext` — normalizes flags, resolves root, preset/ORM/arch/PM and per-command inputs. Config parse errors are captured in `context.configError` instead of thrown. Invalid enum choices throw. |
| `printResult(result?, context?)` | `void` — writes the unified envelope to stdout (one JSON object in JSON mode, human sections otherwise) and relativizes `created[]`/`skipped[]` against `context.root`. |
| `printFailure(error, json?)` | `void` — in JSON mode writes `{ ok: false, error: message }`; otherwise logs via logger. Does **not** set `process.exitCode` itself. |
| `enableJsonMode()` | `void` — sets logger level `silent` and `process.env.RAKITIN_JSON = "1"`. |

**Return vs print/throw contract.** Command functions return plain envelope
payload objects (`{ ok, created, skipped, nextSteps, plan?, message?, data? }`)
and **throw plain `Error`s** for invalid input/configuration; they normally do
not call `printResult`/`printFailure`. The CLI wrapper (`bin/rakitin.js#run`)
is the layer that catches errors, calls `printFailure`, sets
`process.exitCode = 1`, and prints successful envelopes. Only `doctorCommand`
sets `process.exitCode` itself (on failing checks), and the CLI parser catch
also sets it. `printResult` prints `plan[]` only when present (CLI sets it on
`--dry-run`) and distinguishes failure envelopes from command payloads.

### 10.3 `deps`

- **`KIND_DEPENDENCIES`** — kind → package spec list registry (the
  authoritative dependency map; see [integration-tiers.md](./integration-tiers.md)).
- **`DEV_KINDS`** — `Set<string>` of kinds installed as devDependencies
  (`test:dev`).
- **`ORM_KINDS`** — display-name map (`Prisma`, `Sequelize`, `Mongoose`,
  `TypeORM`, `None` → `module:*` kinds).
- **`resolvePackagesForKinds(kinds = [], extraKinds = {})`** — returns
  `{ packages, devPackages, unknownKinds }`; deduplicates packages, routes
  `DEV_KINDS` to `devPackages`, and reports unknown kinds without throwing.
- **`ensureDependencies(kinds = [], options?)`** — options `{ pm?, install = true, dev = false, silent = false, extraKinds = {}, root = process.cwd() }`.
  Returns `Promise<InstallResult> = { success, installed, skipped, failed }`.
  Throws `Kind dependency tidak dikenal: "<kind>"` when a kind is unknown (even
  if `install` is false? Resolution happens first, so yes). Returns a success
  result with empty lists when there are no packages; when `install` is false
  or `isDryRun()` is true, returns `{ success: true, installed: [], skipped: allPackages, failed: [] }`
  without spawning. Otherwise installs once per resolved group using the
  explicit `pm` or detected package manager and `dev` flag.
- **`ormToKind(orm)`** — maps `none`/`no-orm` (or empty/null) to
  `"module:none"`, and `prisma` / `sequelize` / `mongoose` / `typeorm`
  case-insensitively to `"module:<orm>"`; unknown values throw
  `ORM tidak dikenal: "<orm>"`.

### 10.4 `plugins`

- **`createRegistry()`** — empty `PluginRegistry`:
  `{ plugins: [], errors: [], generators: {}, commands: [], hooks: { preGenerate: [], postGenerate: [], preInstall: [], postInstall: [], onError: [] }, extraKinds: {} }`.
- **`loadPlugins({ root = process.cwd(), config = null, logger? })`** — returns
  `{ plugins, errors, registry }` (`PluginLoadResult`). Never throws on load or
  validation failures: errors are collected as `{ entry, message }` and
  malformed plugins/generators/commands/hooks/dependencies are skipped. Config
  entries come from an array, `config.plugins`, or a `Config`-like `.get("plugins")`;
  entries are resolved from the project root (relative/absolute) or the
  project's module resolution chain (bare package names). Plugin API v1
  requires `apiVersion === 1` and a non-empty `name`; `default` exports are
  unwrapped.
- **`getHooks(ctx?)`** — loads/caches the registry for the context root/config
  signature and returns flattened arrays `{ preGenerate, postGenerate, preInstall, postInstall, onError }`.
- **`buildPluginContext(context?, pluginArgs?)`** — returns the plugin context
  `{ root, command, args, json, dryRun, config, logger, safety, naming, plan (getter), registerKind(kind, packages) }`;
  tolerates empty/partial input.
- **`getGenerators(ctx?)`** — object keyed by generator id with
  `{ id, plugin, describe, generate }`.
- **`getExtraKinds(ctx?)`** — copy of plugin-contributed `kind → packages` map
  (also used as `extraKinds` for `ensureDependencies`).
- **`getPluginCommands(ctx?)`** — array copy of normalized
  `{ name, describe, builder?, handler, plugin }` command records.
- **`resolveEntry(entry, root)`** — resolves a plugin entry to an absolute
  module path using the project root rules above; normal resolution errors
  propagate.
- **`resetPlugins()`** — clears the host’s cached registry (call after changing
  the plugin list or in tests).

The registry is cached per root + declared plugin list. Hooks wrap commands
(`preGenerate` → command → `postGenerate`, `onError` on throw) and installs
(`preInstall` → install → `postInstall`); a failing `onError` hook is swallowed
so it cannot mask the original error. Full plugin contract:
[plugin-authoring.md](./plugin-authoring.md).

## 11. Types, errors, and lifecycle

TypeScript consumers can import shared declarations from the root package
(`types/index.d.ts` re-exports `types/internal.d.ts`):

```ts
import type {
  ResultEnvelope,
  PlanEntry,
  WriteVerdict,
  OverwriteVerdict,
  JsonUpdateVerdict,
  EnvMergeVerdict,
  RakitinContext,
  RakitinConfig,
  DetectedProject,
  GenerateResult,
  InstallResult,
  PluginRegistry,
  PluginLoadResult,
  PluginHooks,
  PluginGeneratorRecord,
  PluginCommandRecord,
} from "rakitin";
```

Key shapes (abridged for reference; the `.d.ts` files are authoritative):

```ts
interface PlanEntry {
  op: "create" | "overwrite" | "mkdir" | "install";
  path: string;
  backup?: string | null;
}

interface ResultEnvelope {
  ok: boolean;
  created: string[];
  skipped: string[];
  plan?: PlanEntry[];
  nextSteps: string[];
  message?: string;
  data?: unknown;
  error?: string;
}

interface RakitinContext {
  root: string;
  json: boolean;
  configError: Error | null;
  yes: boolean;
  overwrite: boolean;
  dryRun: boolean;
  install: boolean;
  pm: "npm" | "pnpm" | "yarn" | "bun" | null;
  preset: "basic" | "intermediate" | "advanced";
  arch: "simple" | "modular";
  orm: "none" | "prisma" | "sequelize" | "mongoose" | "typeorm";
  ormExplicit: boolean;
  generateValidationLayer: boolean;
  generateTestFiles: boolean;
  autoIntegrateRouter: boolean;
  // … per-command inputs (name, module, kind, customName, resource, fields,
  //   fromModule, common, all, template, withTests, withValidation, title,
  //   apiVersion, auth, pagination, filtering, wsPath, middleware, spec)
  configValues: Record<string, unknown>;
}

interface DetectedProject {
  root: string;
  detectedAt: string;
  packageJsonError: string | null;
  isNpmProject: boolean;
  packageName: string | null;
  nodeEngine: string | null;
  hasExpress: boolean;
  expressVersion: string | null;
  packageManager: "npm" | "pnpm" | "yarn" | "bun" | null;
  dependencies: Record<string, string>;
  ormsInstalled: Record<string, boolean>;
  structure: {
    hasAppBase: boolean;
    modulesDirExists: boolean;
    modules: Array<{ dirName: string; name: string; architecture: "simple" | "modular" | null }>;
    modularCount: number;
    simpleCount: number;
    mixedArchitectures: boolean;
    hasMainRouter: boolean;
    routerPath: string;
    routerHasMarkers: boolean;
    availableMiddlewares: string[];
  };
  config: {
    file: string | null;
    preset: string | null;
    orm: string | null;
    defaultArchitecture: string | null;
  };
}
```

- **Printed vs returned envelope.** Commands return `ResultEnvelope`-shaped
  payloads. In JSON mode `printResult` emits one object with `ok, created,
  skipped` (always), optional `plan`, always `nextSteps`, and optional
  `message`/`data`. Failures are `{ ok: false, error: "<message>" }` with exit
  code 1. `created[]`/`skipped[]` are root-relative POSIX paths after
  `printResult`; `plan[]` entries use the paths supplied to the safety helpers
  (absolute when callers use `getPaths(root)` snapshots, as the CLI does).
- **Errors.** Library functions throw plain `Error`s with actionable messages
  (invalid names, unknown kinds, invalid config/JSON, missing templates,
  unknown commands/recipes). They do not call `process.exit()`. The CLI wrapper
  catches exceptions, prints the failure envelope/line, and sets
  `process.exitCode = 1`; `doctorCommand` is the one library command that sets
  `process.exitCode = 1` directly for a failing check summary. Wrap direct
  library calls in `try/catch`/`finally` when using safety state.
- **Global state and lifecycle**:
  - Safety runtime (`dryRun`, `overwrite`, `plan`) is process-wide: bracket
    calls with `beginPlan()`/`resetPlan()` or `setDryRun`/`setOverwrite`, reset
    in `finally`.
  - Logger singleton/static instances and file logging are process-wide; JSON
    mode (`enableJsonMode`) mutates the default logger level to `silent` and
    sets `RAKITIN_JSON=1`.
  - Plugin registry cache is keyed by root + declared plugin list; call
    `resetPlugins()` after changing plugins or in tests.
  - Template `defaultEngine` holds a process-wide 200-entry cache; call
    `clearCache()` if needed.
  - APIs accepting `root` (`Config.load(root)`, `detectProject(root)`,
    `ensureDependencies({ root })`, `loadPlugins({ root })`,
    `resolveEntry(entry, root)`) default to `process.cwd()`; pass explicit
    roots in multi-project processes. Library functions do not change
    `process.cwd()` (only the CLI `enterProjectRoot` does).
  - ESM consumers should use default imports; do not rely on synthetic named
    exports.
