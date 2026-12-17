# Configuration Reference (`.rakitinrc.json` v3)

rakitin reads project conventions from an optional configuration file, merged
with `package.json#rakitin` and `RAKITIN_*` environment variables. Presets and
defaults steer generators; an explicit config value always wins over a preset
default.

Related docs: [CLI reference](./cli-reference.md) ·
[Library API](./library-api.md) · [Integration tiers](./integration-tiers.md) ·
[Plugin authoring](./plugin-authoring.md).

---

## 1. File discovery

The active config file is the **first existing** candidate, in order:

1. `.rakitinrc.json`
2. `.rakitinrc`
3. `rakitin.config.json`
4. `rakitin.config.js`

First existing wins; lower-priority files are ignored while a higher-priority
file exists. When no candidate exists, commands that write configuration
(`rakitin init`, `rakitin config set`) create `.rakitinrc.json`. Writes target
the active file and never shadow a `.js` config (see §5).

## 2. Precedence and environment variables

Sources are merged lowest-priority first, so later sources win:

1. **`package.json#rakitin`** — an object with the same keys as the config
   file (parse errors in `package.json` are ignored by config loading and only
   reported at debug level).
2. **Active config file** — the first existing file from §1. JSON files must be
   valid JSON; JSON with comments (JSONC) is rejected with an explicit error
   (`Komentar tidak didukung - hapus komentar lalu coba lagi.`).
3. **`RAKITIN_*` environment variables** — highest priority.

Environment suffix mapping is case-insensitive snake case to camelCase:
`RAKITIN_PACKAGE_MANAGER` → `packageManager`,
`RAKITIN_AUTO_INTEGRATE_ROUTER` → `autoIntegrateRouter`,
`RAKITIN_GENERATE_VALIDATION_LAYER` → `generateValidationLayer`,
`RAKITIN_GENERATE_TEST_FILES` → `generateTestFiles`. Only keys in
`CONFIG_KEYS` are read; unknown `RAKITIN_*` variables are ignored.

Scalar parsing in the library config loader:

- `"true"` and `"false"` → boolean `true`/`false` (case-sensitive).
- Any other non-empty value for which `Number(value)` is not `NaN` → number
  (e.g. `RAKITIN_VERSION=3` → `3`).
- Everything else (including an empty string) stays a string.

Environment values are scalar only; a `plugins` array cannot be expressed via
env parsing and should be set in the config file, `package.json#rakitin`, or
with `rakitin config set plugins ...`. Enum/type validation is enforced by the
schema and CLI commands, not by raw env loading.

Recognized env variables (all optional):
`RAKITIN_VERSION`, `RAKITIN_PRESET`, `RAKITIN_ARCH`, `RAKITIN_ORM`,
`RAKITIN_PACKAGE_MANAGER`, `RAKITIN_AUTO_INTEGRATE_ROUTER`,
`RAKITIN_GENERATE_VALIDATION_LAYER`, `RAKITIN_GENERATE_TEST_FILES`,
`RAKITIN_PLUGINS`.

## 3. Schema and fields

`rakitin.schema.json` is the JSON Schema (draft-07) for v3 configuration. It
sets `"type": "object"`, `"additionalProperties": false`, and
`"required": ["version"]`. Unknown properties are rejected by schema
validation; `rakitin doctor` reports unknown config keys as a warning, and
`rakitin config set` refuses unknown keys.

| Field | Type | Required | Enum / constraint | Default when unset | Controls |
| --- | --- | --- | --- | --- | --- |
| `$schema` | string | no | URL | omitted (seeded by `init`/`config set`) | Editor schema validation; not a `config set` key. |
| `version` | integer | **yes** | `const: 3` | none (seeded as `3`) | Config schema version. |
| `preset` | string | no | `basic`, `intermediate`, `advanced` | `null` (auto-detected) | Steers validation/test defaults and ORM fallback; see §4. |
| `arch` | string | no | `simple`, `modular` | `null` (resolved to `modular`) | Default architecture for `add module`. |
| `orm` | string | no | `none`, `prisma`, `sequelize`, `mongoose`, `typeorm` | `null` (resolved from preset: `none` for basic, else `prisma`) | Default ORM for `add module` and ORM scaffolding. |
| `packageManager` | string | no | `npm`, `pnpm`, `yarn`, `bun` | `null` (resolved from lockfile / CLI default) | Package manager used for dependency installs. |
| `autoIntegrateRouter` | boolean | no | `true` / `false` | `true` | Whether `add module` wires the module into the main router automatically. |
| `generateValidationLayer` | boolean | no | `true` / `false` | `false` in defaults; resolved from preset (`true` for intermediate/advanced) | Generate Joi validation artifacts by default. |
| `generateTestFiles` | boolean | no | `true` / `false` | `false` in defaults; resolved from preset (`true` for advanced) | Generate module test files by default. |
| `plugins` | string[] | no | array of strings | `[]` | Plugin package names or relative paths to load (see [plugin-authoring.md](./plugin-authoring.md)). |

`DEFAULT_CONFIG` in `rakitin/config` supplies the runtime defaults above and
`version: 3`; fields left out of a config file stay unset (`null`) so presets
and detection can resolve them.

### Complete example

```json
{
  "$schema": "https://raw.githubusercontent.com/Reinvy/rakitin/main/rakitin.schema.json",
  "version": 3,
  "preset": "intermediate",
  "arch": "modular",
  "orm": "prisma",
  "packageManager": "npm",
  "autoIntegrateRouter": true,
  "generateValidationLayer": true,
  "generateTestFiles": false,
  "plugins": ["./plugins/audit.js", "rakitin-plugin-metrics"]
}
```

`rakitin init` writes this shape (with the resolved values and any preserved
`plugins` array). `$schema` is optional at runtime but enables editor
validation against the shipped schema.

## 4. Preset and default resolution

Resolution order matches the CLI context builder:

1. **`preset`** = `--preset` → configured `preset` → auto-detect.
   Auto-detect: an explicit/configured `orm: "none"` ⇒ `basic` (even if ORM
   packages are installed); otherwise an installed ORM or a non-`none`
   `--orm`/configured ORM ⇒ `intermediate`, else `basic`.
2. **`orm`** = `--orm` → configured `orm` → `none` when the preset is `basic`,
   else `prisma`.
3. **`arch`** = `--arch` → configured `arch` → `modular`.
4. **`generateValidationLayer`** = configured value → `preset !== "basic"`.
5. **`generateTestFiles`** = configured value → `preset === "advanced"`.
6. **`packageManager`** = `--pm` → configured `packageManager` → lockfile
   detection (falling back to `npm` where a command requires a concrete
   manager).

| Preset | ORM fallback | `generateValidationLayer` | `generateTestFiles` |
| --- | --- | --- | --- |
| `basic` | `none` | off (unless explicitly configured `true`) | off |
| `intermediate` | configured/`--orm` or `prisma` | on (unless explicitly configured `false`) | off (unless explicitly configured `true`) |
| `advanced` | configured/`--orm` or `prisma` | on (unless configured `false`) | on (unless explicitly configured `false`) |

Presets steer defaults and do not restrict which commands can run. Explicit
values in `package.json#rakitin`, the active config file, or `RAKITIN_*` env
win over the preset defaults above.

Unknown enum values are rejected case-insensitively with choices:
`Preset tidak dikenal`, `Arsitektur tidak dikenal`, `ORM tidak dikenal`,
`Package manager tidak dikenal`.

## 5. Config file forms

- **JSON files** (`.rakitinrc.json`, `.rakitinrc`, `rakitin.config.json`):
  parse with `JSON.parse`. Comments are not supported; JSONC is rejected with
  an error instructing you to remove comments. The top level must be a JSON
  object.
- **CommonJS module** (`rakitin.config.js`): may export a plain object or a
  function receiving the current config object and returning an object:

  ```js
  // rakitin.config.js
  module.exports = (current) => ({
    ...current,
    version: 3,
    preset: "intermediate",
    plugins: ["./plugins/audit.js"],
  });
  ```

  `module.exports.default` is unwrapped, and the require cache is cleared
  before loading so an edited file is re-read. Load/parse errors from the
  module propagate to the command.
- **`.js` configs are read-only for CLI writes.** `rakitin config set`,
  `rakitin init --force`, and `rakitin plugin add|remove` refuse to mutate a
  `.js` config with:
  `Config aktif "<name>" bukan JSON; edit file tersebut secara manual.`
  Edit the JS file directly instead of creating a shadowing JSON file.

`rakitin init` without `--force` leaves an existing config untouched and
reports it in `skipped[]`. `rakitin init --force` regenerates the active JSON
config through the safety layer (`.bak` backup) and **preserves the existing
`plugins` array** while updating the other resolved fields.

## 6. `rakitin config list|get|set`

```bash
rakitin config                     # default action: list
rakitin config list
rakitin config get <key>
rakitin config set <key> <value>
```

- **`list`** (default) resolves all sources with `Config.load(root).all()`,
  reports the resolved config in `data.config` and a detected project summary
  in `data.project`, and renders a human table in non-JSON mode. Read-only.
- **`get <key>`** requires one of the accepted keys. It returns
  `data: { key, value }`; a missing/unset value throws
  `Config key "<key>" belum diset di proyek ini.` Read-only.
- **`set <key> <value>`** validates the key and coerces the value, then
  mutates the active config file through `safety.updateJsonFile` (parse →
  mutate → backup/plan-aware). It seeds `$schema` and `version: 3` when absent.
  The file is reported in `created[]`, or in `skipped[]` with a no-op result
  when the value was already set. Under `--dry-run`, nothing is written and
  `plan[]` records the planned overwrite; under `--json` only the envelope is
  printed. It never prompts (`--yes` has no effect). A `.js` config is refused
  as described in §5.

Accepted keys (`CONFIG_KEYS`): `version`, `preset`, `arch`, `orm`,
`packageManager`, `autoIntegrateRouter`, `generateValidationLayer`,
`generateTestFiles`, `plugins`. Any other key throws
`Kunci config tidak dikenal: "<key>". Pilihan: ...`.

Value coercion:

| Key | Accepted input | Result / errors |
| --- | --- | --- |
| `version` | integer string `"3"` | Must be integer `3`, else `Nilai version harus 3 (skema config rakitin v3). Diterima: "<raw>".` |
| `preset` | case-insensitive `basic`, `intermediate`, `advanced` | Lowercased string; invalid ⇒ `Nilai preset tidak valid: "<raw>". Pilihan: ...` |
| `arch` | case-insensitive `simple`, `modular` | Lowercased string; invalid ⇒ `Nilai arch tidak valid: ...` |
| `orm` | case-insensitive `none`, `prisma`, `sequelize`, `mongoose`, `typeorm` | Lowercased string; invalid ⇒ `Nilai orm tidak valid: ...` |
| `packageManager` | case-insensitive `npm`, `pnpm`, `yarn`, `bun` | Lowercased string; invalid ⇒ `Nilai packageManager tidak valid: ...` |
| `autoIntegrateRouter`, `generateValidationLayer`, `generateTestFiles` | boolean or `true|1|yes|y` / `false|0|no|n` (case-insensitive) | Boolean; otherwise `Nilai <key> harus boolean (true|false). Diterima: "<raw>".` |
| `plugins` | JSON array string starting with `[` (e.g. `'["a","./b.js"]'`) or comma-separated list; empty string ⇒ `[]` | Array of trimmed strings; invalid JSON/array/empty entries ⇒ `Nilai plugins harus ...`. |

When rewriting a JSON config, keys are ordered canonically:
`$schema`, `version`, `preset`, `arch`, `orm`, `packageManager`,
`autoIntegrateRouter`, `generateValidationLayer`, `generateTestFiles`,
`plugins`. Any unknown/legacy keys already in the file are preserved after
those known keys rather than silently dropped (they remain invalid against the
strict schema and are reported by `doctor` as warnings).

```bash
rakitin config list
rakitin config get orm
rakitin config set orm mongoose
rakitin config set autoIntegrateRouter false
rakitin config set plugins '["rakitin-plugin-audit","./plugins/x.js"]'
rakitin config set arch simple --dry-run --json | jq '.plan'
```

## 7. Plugin entries

`plugins` is an array of strings. Each entry may be:

- a **package name** (including scoped packages) resolved through the
  project's `node_modules` chain from the project root, or
- a **relative/absolute path** to a plugin module resolved against the project
  root (e.g. `"./plugins/audit.js"`).

Loading is best-effort: a missing or malformed plugin is reported in
`data.errors` / `doctor` warnings and never aborts the command. Use
`rakitin plugin list`, `plugin add <entry>`, `plugin remove <name>`, and
`plugin info <name>` to manage the list. Plugin API v1 shape, hooks, commands,
generators, and dependency kinds are documented in
[plugin-authoring.md](./plugin-authoring.md).
