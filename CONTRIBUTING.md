# Contributing to rakitin

Thanks for contributing to **rakitin**, an integration-first CLI and library
for adding modules, routes, validation, API docs, GraphQL, WebSocket, tests,
and plugins to existing Express projects.

By participating you agree to follow the
[Code of Conduct](CODE_OF_CONDUCT.md). **Do not report security
vulnerabilities in a public issue** — follow the private reporting process in
[SECURITY.md](SECURITY.md).

## Requirements

- **Node.js** `^22.13.0 || >=23.5.0`
- **npm** and **Git**
- **CommonJS-only codebase**: no build or bundler step; shipped `lib/` and
  `bin/` must not contain ESM `import`/`export` syntax. ESM consumers use
  default-import CJS interop through the `exports` map.

## Development setup

1. Fork and clone the repository:

   ```bash
   git clone https://github.com/<your-username>/rakitin.git
   cd rakitin
   git remote add upstream https://github.com/Reinvy/rakitin.git
   npm install
   ```

2. Create a branch from `development`:

   ```bash
   git fetch upstream
   git checkout -b feat/short-description upstream/development
   ```

3. Open pull requests against the **`development`** branch. Promotion from
   `development` to `main` is a maintainer release action documented in
   [docs/releasing.md](docs/releasing.md).

## Before coding

- Bug fixes and documentation fixes can go straight to a PR with the relevant
  issue/context and reproduction or rationale.
- Open an issue first for new features or breaking changes so the approach can
  be discussed before implementation.
- Read the guide for the area you are touching:
  - [docs/coding-standards.md](docs/coding-standards.md) — mandatory rules
  - [docs/architecture.md](docs/architecture.md) — layering and internals
  - [docs/adding-generators.md](docs/adding-generators.md) — new generators
  - [docs/plugin-authoring.md](docs/plugin-authoring.md) — plugin API v1

## Commands and checks

All scripts come from `package.json`:

| Command | Purpose |
| --- | --- |
| `npm test` | Full Jest suite. Must leave the git tree clean (hermetic repo guard). |
| `npm run test:ci` | CI variant (`jest --ci --coverage --watchAll=false`). |
| `npm run test:unit` | Unit suites under `tests/unit`. |
| `npm run test:integration` | Integration suites under `tests/integration`. |
| `npm run test:e2e` | E2E suites under `tests/e2e` (real CLI, `--no-install`). |
| `npm run test:real-project` | Standalone real-project smoke (`node tests/scripts/test-real-project.js`). |
| `npm run lint` | ESLint over the repository (includes `lib/**` console restriction). |
| `npm run lint:fix` | ESLint with automatic fixes. |
| `npm run typecheck` | `tsc --noEmit` over `types/`. |
| `npm run typecheck:strict` | `tsc --noEmit --strict` over `types/`. |
| `npm run format` | Prettier write for `lib/**/*.js`, `bin/*.js`, `tests/**/*.js`. |
| `npm run format:check` | Prettier check for `lib/**/*.js` and `bin/*.js`. |
| `npm start` | Run the CLI locally (`node bin/rakitin.js`). |

**Required before every PR:** `npm run lint`, `npm run typecheck`, and
`npm test`. When touching CLI/E2E paths, also run
`npm run test:real-project`. `npm test` must leave the repository clean: the
suite harness runs in per-suite `mkdtemp` directories, blocks child processes
by default, and fails if `package.json` or `package-lock.json` changes.

CI runs on Node **22.x and 24.x** (`npm run test:ci`) plus the tree-clean gate
`git diff --exit-code`, lint, typecheck, and a smoke job running
`npm run test:real-project` and headless CLI checks in a throwaway project.
PRs target `development`.

## Coding rules summary

The authoritative rules live in
[docs/coding-standards.md](docs/coding-standards.md). Key invariants:

- **Write through the safety layer** (`lib/safety.js`): `writeFileIfNotExistsSafe`,
  `overwriteWithBackup`, `updateJsonFile`, `mergeEnvExample`,
  `buildMarkedBlock`. Never write user-project files with raw `fs.writeFileSync`.
- **Naming via `lib/naming.js`**: use `assertSafeName` for user input,
  `toIdentifier` for generated JS identifiers, and `getModuleVariants` for file
  variants. Never interpolate raw names into generated code.
- **Lazy paths via `getPaths(root)`** (or access-time getters): never
  destructure path constants at module load; paths must resolve at call time.
- **No `console.*` outside `lib/utils/logger.js`** (enforced for `lib/**`).
- **CommonJS only** under shipped `lib/` and `bin/`; no build step.
- **Validate generated JS by compiling it** (`new vm.Script` / `node --check`),
  never by `require()`-ing target project files.
- **Hermetic tests**: real filesystem only inside the suite's `tempDir`, no
  network, no child-process spawning unless explicitly opted in. Read
  [tests/README.md](tests/README.md) and
  [docs/real-project-testing-rules.md](docs/real-project-testing-rules.md).
- Write JSDoc for public functions, throw plain `Error`s in library code, and
  never call `process.exit()` outside the CLI wrapper/doctor path.

## Documentation and changelog duty

Update docs together with behavior changes:

- [docs/cli-reference.md](docs/cli-reference.md) for command, flag, JSON
  envelope, or safety/dry-run changes.
- [docs/library-api.md](docs/library-api.md) for public exports or TypeScript
  declarations.
- [README.md](README.md) for user-visible behavior, quick-start flows, or npm
  metadata examples.
- [CHANGELOG.md](CHANGELOG.md) under `[Unreleased]` using the commit/change
  style below.
- [docs/configuration.md](docs/configuration.md) when `.rakitinrc.json` fields,
  defaults, or env parsing change.

## Commits and pull requests

Use Conventional Commit-style messages:

```text
feat(cli): add --dry-run summary for config set
fix(safety): keep unique .bak.1 backups on repeated overwrite
refactor(commands): share envelope relativization helper
feat(plugin): expose plugin generator dependency kinds
chore!: drop Node 20 support
```

Mark breaking changes with `!` and/or a `BREAKING CHANGE:` footer describing
the migration path. Fill in [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md):

- describe what changed and why, with linked issue(s),
- list tests/commands you ran and their results,
- call out breaking changes and migration notes,
- keep the PR focused; split unrelated changes into separate PRs.

## Review and merge

- A maintainer reviews for correctness, safety-layer compliance, test coverage,
  and documentation/changelog updates.
- CI must pass before merge; address review comments by pushing to the same
  branch.
- Maintainers merge into `development`. Release promotion to `main`, tagging,
  and npm publishing are maintainer-only actions described in
  [docs/releasing.md](docs/releasing.md).

Thanks for helping keep rakitin safe and predictable for existing projects.
