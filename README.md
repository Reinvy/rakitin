# rakitin

[![npm version](https://img.shields.io/npm/v/rakitin.svg)](https://www.npmjs.com/package/rakitin)
[![CI](https://github.com/Reinvy/rakitin/actions/workflows/ci.yml/badge.svg)](https://github.com/Reinvy/rakitin/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/node-%5E22.13.0%20%7C%7C%20%3E%3D23.5.0-brightgreen)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/Reinvy/rakitin/blob/main/LICENSE)

Integration-first CLI and library for adding modules, routes, validation, API
docs, GraphQL, WebSocket, tests, and plugins to existing Express projects.
rakitin v3 is CommonJS-only and never rewrites your code without a safety
layer and a backup.

**Contents:** [Why rakitin](#why-rakitin) · [Requirements](#requirements-and-compatibility) · [Installation](#installation) · [Quick start](#quick-start) · [Commands](#commands) · [Global flags](#global-flags) · [JSON output](#json-output-and-ci-recipes) · [Safety](#safety-guarantees) · [Configuration](#configuration) · [Tiers](#integration-tiers) · [Plugins](#plugins) · [Library API](#library-api) · [Documentation](#documentation) · [v3 changes](#v3-changes-and-migration) · [Contributing](#contributing-and-development) · [License](#license)

## Why rakitin

Most scaffolders only create greenfield projects. rakitin is built for the
Express app you already have in production:

| Principle | Meaning |
| --- | --- |
| **Detect-first** | It introspects architecture, ORM, modules, package manager, and router markers before writing anything. |
| **Additive-only** | New modules and layers are added into your project; existing files are never rewritten behind your back. |
| **Never destructive** | Router edits happen only between explicit markers, overwrites keep a uniquely named `.bak`, and `--dry-run` previews every write with zero filesystem mutation. |
| **Scriptable** | Every command is flag-complete and emits one JSON object under `--json` — built for CI pipelines and AI agents. |

## Requirements and compatibility

- **Node.js**: `^22.13.0 || >=23.5.0`
- **Module system**: CommonJS-only package (`main: lib/index.js`, no ESM build,
  no build step). ESM consumers use default-import CJS interop.
- **Package managers**: `npm`, `pnpm`, `yarn`, `bun` (detected from lockfiles or
  pinned with `--pm`).
- **ORMs**: `none`, `prisma`, `sequelize`, `mongoose`, `typeorm`.
- **Runtime dependencies**: exactly `ejs`, `inquirer`, `yargs`. ORM drivers,
  Express, `graphql`, `ws`, and test packages are installed into **your**
  project on demand; Express is never installed by rakitin.

## Installation

```bash
npx rakitin                      # run without installing
npm install -g rakitin           # install the CLI globally
npm install rakitin              # install as a library for the programmatic API
```

There is no `postinstall` hook and no build step.

## Quick start

Inside an existing Express project (use a throwaway directory to try it):

```bash
rakitin init                                                    # optional: .rakitinrc.json + base scaffolding
rakitin add module user --arch modular --orm none --yes --no-install
rakitin integrate
rakitin doctor
```

`rakitin init` is optional and writes `.rakitinrc.json` plus base router/ORM
scaffolding. `rakitin add module` with no positional argument opens the
interactive fallback unless `--yes` is set (then it exits 1 with an example).
Add `--dry-run` to preview the plan or `--json` for machine output; see the
[CLI reference](https://github.com/Reinvy/rakitin/blob/main/docs/cli-reference.md)
for flags, defaults, and errors.

## Commands

| Command | Purpose |
| --- | --- |
| `rakitin` | Non-interactive project summary: package manager, Express version, module counts, preset, ORM, router marker state, plugin errors, and next steps. Exits 0. |
| `rakitin init` | Write `.rakitinrc.json` (v3 schema) plus base router and ORM scaffolding. `--express` scaffolds a new Express app; `--force` regenerates the config with a `.bak`. |
| `rakitin config list\|get\|set` | Inspect resolved config or update `.rakitinrc.json`; keys and values are validated against the v3 schema. |
| `rakitin add module <name>` | Full module (`--arch simple\|modular`, `--orm none\|prisma\|sequelize\|mongoose\|typeorm`, `--template crud\|readonly\|graphql\|realtime`, `--with-tests`). |
| `rakitin add middleware <kind>` | `custom`, `auth`, `logger`, `error`, `request-time` (`--custom-name` for custom). |
| `rakitin add util <kind>` | `custom`, `date`, `string`, `number`, `array`, `object`, `file`, `crypto`, `uuid`, `env`, `url`, `color`, `math`, `validation`, `regex`, `time`. |
| `rakitin add config <kind>` | `app`, `database`, `jwt`, `cors`, `logger`, `mailer`, `cloud`, `payment`, `redis`, `socket`, `env`, `custom` plus an idempotent `.env.example` section. |
| `rakitin add endpoint <module>` | CRUD resource inside an existing module (`--resource`, `--fields`, `--no-pagination`, `--no-filtering`), mounted into the module router. |
| `rakitin add validation <name\|common>` | Joi schemas (`--fields`, `--from-module`, `--common`). |
| `rakitin add docs <kind>` | `openapi-json`, `openapi-yaml`, `swagger-ui`, `complete` (`--title`, `--api-version`, `--no-auth`). |
| `rakitin add test <module\|--all>` | Jest + supertest spec per module. |
| `rakitin add graphql [--module <m>]` | GraphQL layer (`graphql` + `graphql-http`) with per-module schema/resolver wiring. |
| `rakitin add websocket [--module <m>] [--path </ws>]` | WebSocket layer (`ws`) with a handler registry. |
| `rakitin recipe auth\|swagger\|test\|docker` | Composite, production-shaped bundles. |
| `rakitin integrate` | Marker-based router integration for all detected modules. |
| `rakitin plugin list\|add\|remove\|info` | Manage plugins declared in `.rakitinrc.json`. |
| `rakitin doctor` | Health check: dangling requires, missing dependencies, router marker state, config validity, plugin errors. |
| `rakitin info` | Read-only detected-project summary. |
| `rakitin list` | Catalog of everything rakitin can generate, derived from the live registries. |

### `rakitin integrate` in detail

```bash
rakitin integrate --middleware auth,logger
```

- Finds every module under `app/modules` and wires it into
  `app/routes/index.js` inside the `/* rakitin:routes:start */` …
  `/* rakitin:routes:end */` marker region.
- Emits the same uniform shape for both architectures:
  `const userRouter = require('../modules/user/routes/user.router.js')` +
  `router.use('/user', userRouter)`; never a controller member reference.
- Rewrites only the marked region (routes outside stay byte-for-byte intact),
  wires a middleware only when its file exists, reports missing module routers
  in `skipped[]` (never dangling `require()`), and keeps the old content as
  `index.js.bak` (then `.bak.1`, …).

## Global flags

Available on every command (declared once in `bin/rakitin.js`):

| Flag | Alias | Default | Description |
| --- | --- | --- | --- |
| `--cwd <dir>` | — | `process.cwd()` | Run against another project root. Applied exactly once. |
| `--yes` | `-y` | `false` | Non-interactive: use defaults, never prompt. |
| `--overwrite` | `-o` | `false` | Re-write existing files through `overwriteWithBackup`, keeping the previous bytes in `.bak` (`.bak.1`, …). |
| `--dry-run` | — | `false` | Print the exact write plan. Zero filesystem mutations and zero install/generation child processes. |
| `--json` | — | `false` | Machine-readable stdout (also enabled by `RAKITIN_JSON=1`). |
| `--install` / `--no-install` | — | installs **on** | Installs dependencies by default; `--no-install` skips every dependency install. |
| `--auto-integrate` / `--no-auto-integrate` | — | `true` (or rc value) | Whether `add module` wires the new module into `app/routes/index.js`. |
| `--preset <p>` | — | auto-detected | `basic`, `intermediate`, or `advanced`. |
| `--arch <a>` | — | `modular` (or rc value) | `simple` or `modular`. |
| `--orm <o>` | — | see CLI reference | `none`, `prisma`, `sequelize`, `mongoose`, or `typeorm`. |
| `--pm <m>` | — | detected from lockfile | `npm`, `pnpm`, `yarn`, or `bun`. |
| `--middleware <csv>` | — | — | Comma-separated middleware names for `integrate`. |
| `--cli-version` | — | — | Print the rakitin version and exit 0. |

`--version` is deliberately unbound (`.version(false)`); use `--cli-version`
to print the CLI version, while `--api-version` remains free for `add docs`.

## JSON output and CI recipes

`--json` (or `RAKITIN_JSON=1`) prints exactly one JSON object on stdout:

```json
{
  "ok": true,
  "created": ["app/modules/order/controllers/order.controller.js"],
  "skipped": [],
  "nextSteps": ["Module 'order' otomatis terhubung di app/routes/index.js"],
  "data": { "module": "order", "architecture": "modular", "orm": "Prisma" }
}
```

- `ok`, `created[]`, `skipped[]`, and `nextSteps[]` always appear; `created[]`
  and `skipped[]` are project-root-relative POSIX paths. `message` and `data`
  appear only when the command provides them.
- `plan[]` is emitted only under `--dry-run`: entries are `{op, path, backup?}`
  with absolute paths and ops `create`, `overwrite`, `mkdir`, or `install`.
- Failure prints `{ "ok": false, "error": "<message>" }` and exits 1.

```bash
# 1. plan first: inspect every write, nothing happens
rakitin add module order --arch modular --orm prisma --dry-run --json | jq '.plan'

# 2. execute headlessly, machine-readable, offline
rakitin add module order --arch modular --orm prisma --yes --no-install --json \
  | jq -e '(.ok == true) and (.created | length > 0)'

# 3. wire + verify
rakitin integrate --json | jq -e '.ok == true'
rakitin doctor --json | jq -e '.ok == true'
```

## Safety guarantees

- **Marker-only edits** — managed regions (main router, module resources,
  GraphQL SDL/resolvers, WebSocket registry) are regenerated in place; bytes
  outside them are preserved exactly.
- **Dry-run never mutates** — `--dry-run` records the plan and performs zero
  filesystem mutations and zero install/generation child processes.
- **Backups before overwrite** — every overwrite and managed-region rewrite
  keeps the previous bytes in `<file>.bak`, then `.bak.1`, `.bak.2`, …; an
  existing backup is never clobbered and existing files are skipped in
  `skipped[]` without `--overwrite`.
- **Centralized JSON/env helpers** — JSON files are mutated only through
  `safety.updateJsonFile` (parse → mutate → `.bak`), and `.env.example` only
  through `safety.mergeEnvExample` (idempotent per marker).

For internals and marker-engine details, see the
[architecture document](https://github.com/Reinvy/rakitin/blob/main/docs/architecture.md).

## Configuration

`.rakitinrc.json` uses the v3 schema (`version: 3`, `$schema` URL, and exact
keys: `preset`, `arch`, `orm`, `packageManager`, `autoIntegrateRouter`,
`generateValidationLayer`, `generateTestFiles`, `plugins`). Precedence is
`package.json#rakitin` → active config file → `RAKITIN_*` environment
variables (env wins). The first existing file among `.rakitinrc.json`,
`.rakitinrc`, `rakitin.config.json`, `rakitin.config.js` is used; `config set`
refuses to modify a `.js` config.

```bash
rakitin config list
rakitin config get orm
rakitin config set arch simple
```

Presets steer defaults: `basic` (`orm: none`, validation off, tests off),
`intermediate` (validation on), `advanced` (validation + test files on).
Presets do not restrict commands. Full schema, discovery, and precedence rules:
[configuration reference](https://github.com/Reinvy/rakitin/blob/main/docs/configuration.md).

## Integration tiers

### Basic — zero extra dependencies

Pure-Express modules (`--orm none`), middlewares, utils, and configs:

```bash
rakitin init
rakitin add module product --arch simple --orm none --yes
rakitin add middleware logger
rakitin add util uuid
rakitin add config cors
rakitin integrate
```

### Intermediate — ORM wiring, validation, API docs

ORM packages plus Joi validators, resource endpoints, GraphQL/WebSocket, and
OpenAPI specs:

```bash
rakitin add module invoice --arch modular --orm prisma --yes
rakitin add validation invoice --fields number:string:true,total:number
rakitin add endpoint invoice --resource items --fields label:string,amount:number
rakitin add graphql --module invoice
rakitin add websocket --module invoice
rakitin add docs openapi-yaml
```

### Advanced — recipes and the full production stack

```bash
rakitin init --preset advanced
rakitin recipe auth          # JWT middleware + user module + validators + env
rakitin recipe swagger       # swagger-jsdoc spec + app/docs entry
rakitin recipe test          # jest.config.js + tests/setup.js + module specs
rakitin recipe docker        # multi-stage Dockerfile + .dockerignore
```

Dependency matrices: [integration tiers](https://github.com/Reinvy/rakitin/blob/main/docs/integration-tiers.md).

## Plugins

Extend rakitin with generators, commands, hooks, and dependency kinds:

```json
{
  "version": 3,
  "plugins": ["./plugins/audit.js", "rakitin-plugin-metrics"]
}
```

```bash
rakitin plugin list --json        # loaded plugins + load errors
rakitin add audit-log --yes       # invoke a plugin generator
```

See the [plugin authoring guide](https://github.com/Reinvy/rakitin/blob/main/docs/plugin-authoring.md)
for the API v1 shape (`apiVersion`, `generators`, `commands`, `hooks`,
`dependencies`) and the `ctx` contract.

## Library API

`rakitin` exposes the CLI's building blocks; every subpath ships types and works from CommonJS or ESM default-import interop.

| Import path | Runtime exports |
| --- | --- |
| `rakitin` | `version`, `bareSummary`, and namespaces `config`, `naming`, `safety`, `project`, `commands`, `deps`, `plugins` |
| `rakitin/config` | `Config`, `createConfig`, `DEFAULT_CONFIG`, `CONFIG_FILES`, `CONFIG_KEYS`, `PRESETS` |
| `rakitin/naming` | six case converters, `normalizeModuleName`, `getModuleVariants`, `toIdentifier`, `toSafeFileName`, `assertSafeName`, `sanitizeFieldName`, `toFieldIdentifier`, `RESERVED_WORDS`, `clearNamingCaches` |
| `rakitin/safety` | plan/runtime helpers (`beginPlan`, `getPlan`, `resetPlan`, `isDryRun`, `setDryRun`, `isOverwrite`, `setOverwrite`, `runtime`), write helpers (`writeFileIfNotExistsSafe`, `overwriteWithBackup`, `writeOutcome`, `updateJsonFile`, `mergeEnvExample`), marker builders/constants, `backupPathFor` |
| `rakitin/utils` | `ensureDir`, `writeFileIfNotExists`, `relativePosix`, six case converters (`toPascalCase`, `toCamelCase`, `toKebabCase`, `toSnakeCase`, `toTitleCase`, `toConstantCase`), `normalizeModuleName` |
| `rakitin/utils/logger` | default logger, `Logger`, `COLORS`, `LOG_LEVELS`, `SYMBOLS` |
| `rakitin/ui` | `Spinner`, `ProgressBar`, `StepProgress`, `createSpinner`, `createProgressBar`, `createStepProgress`, `SPINNER_FRAMES`, `COLORS`, `CHECKMARK`, `CROSS`, `ARROW` |
| `rakitin/ui/progress` | same core progress primitives as `rakitin/ui` |
| `rakitin/template` | `TemplateEngine`, `renderTemplate`, `defaultEngine` |
| `rakitin/template/engine` | `TemplateEngine`, `renderTemplate`, `defaultEngine` |

```js
// CommonJS
const { naming, safety, version } = require("rakitin");
const { Config } = require("rakitin/config");
console.log(version, naming.toIdentifier("user-profile")); // "3.0.0 userProfile"
```

```js
// ESM default-import interop
import naming from "rakitin/naming";
console.log(typeof naming.assertSafeName); // "function"
```

Complete signatures, option shapes, verdict objects, and examples:
[library API reference](https://github.com/Reinvy/rakitin/blob/main/docs/library-api.md).

## Documentation

The [documentation index](https://github.com/Reinvy/rakitin/blob/main/docs/README.md) groups every guide. Direct links:

- [CLI reference](https://github.com/Reinvy/rakitin/blob/main/docs/cli-reference.md) · [Library API](https://github.com/Reinvy/rakitin/blob/main/docs/library-api.md) · [Configuration](https://github.com/Reinvy/rakitin/blob/main/docs/configuration.md)
- [Integration tiers](https://github.com/Reinvy/rakitin/blob/main/docs/integration-tiers.md) · [Plugin authoring](https://github.com/Reinvy/rakitin/blob/main/docs/plugin-authoring.md) · [GraphQL](https://github.com/Reinvy/rakitin/blob/main/docs/graphql.md) · [WebSocket](https://github.com/Reinvy/rakitin/blob/main/docs/websocket.md)
- [Migrating v2 → v3](https://github.com/Reinvy/rakitin/blob/main/docs/migration-v2-to-v3.md) · [Migrating v1 → v2](https://github.com/Reinvy/rakitin/blob/main/docs/migration-v1-to-v2.md)

## v3 changes and migration

- **CJS-only, Node `^22.13.0 || >=23.5.0`** — no `dist/` ESM build; runtime deps are exactly `ejs`, `inquirer`, `yargs`.
- **Legacy stack removed** — the interactive menu, `rakitin router`, and interactive module/router flows.
- **Uniform router wiring** — both architectures emit `const <id> = require(...)` + `router.use('/<kebab>', <id>)`.
- **Hardened contracts** — one JSON envelope, `--dry-run` zero mutation, `--no-install`/`--pm` everywhere, uniquely named `.bak` backups.
- **New families** — plugins, GraphQL, WebSocket, test files, and module templates (`crud`, `readonly`, `graphql`, `realtime`).

Upgrade details and breaking changes:
[migration v2 → v3](https://github.com/Reinvy/rakitin/blob/main/docs/migration-v2-to-v3.md).

## Contributing and development

```bash
git clone https://github.com/Reinvy/rakitin.git
cd rakitin && npm install
```

| Script | Purpose |
| --- | --- |
| `npm test` | Full Jest suite; must leave the git tree clean. |
| `npm run test:ci` | CI variant (`--ci --coverage --watchAll=false`). |
| `npm run test:unit` / `test:integration` / `test:e2e` | Focused suites. |
| `npm run test:real-project` | Standalone E2E smoke in throwaway temp projects (`--no-install`). |
| `npm run lint` / `lint:fix` | ESLint flat config including `no-console` scoped to `lib/**`. |
| `npm run typecheck` | `tsc --noEmit` over `types/`. |
| `npm run format` / `format:check` | Prettier. |
| `npm start` | Run the CLI locally (`node bin/rakitin.js`). |

A change must pass `npm run lint`, `npm run typecheck`, and `npm test`.
Tests are hermetic (`mkdtemp` cwd, blocked `child_process`, repository hash
guard); generated JS is validated by compiling (`new vm.Script` / `node --check`),
never by `require()`-ing target files. Read
[CONTRIBUTING.md](https://github.com/Reinvy/rakitin/blob/main/CONTRIBUTING.md)
and the [documentation index](https://github.com/Reinvy/rakitin/blob/main/docs/README.md)
before opening a PR against `development`.

## License

MIT © [Reinvy](https://github.com/Reinvy)

- [GitHub repository](https://github.com/Reinvy/rakitin)
- [Issues](https://github.com/Reinvy/rakitin/issues)
- [npm package](https://www.npmjs.com/package/rakitin)
