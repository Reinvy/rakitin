# rakitin Documentation

Index of guides and references in this repository. For the npm landing page,
start with the root [README](../README.md#quick-start).

## Users

- [README quick start](../README.md#quick-start) — installation, first module,
  integration, and doctor flow.
- [CLI reference](./cli-reference.md) — commands, flags, JSON envelope,
  dry-run/safety semantics, dependency matrix.
- [Library API reference](./library-api.md) — public subpaths, programmatic
  commands, safety/config/naming/plugin/deps APIs, TypeScript types.
- [Configuration reference](./configuration.md) — `.rakitinrc.json` v3 schema,
  discovery, precedence/env, presets, and `rakitin config`.
- [Integration tiers](./integration-tiers.md) — basic/intermediate/advanced
  tiers and authoritative dependency matrices.
- [Module examples](./module-examples.md) — generated module layouts and
  architecture examples.
- [GraphQL layer](./graphql.md) — `add graphql`, schema/resolver markers, usage.
- [WebSocket layer](./websocket.md) — `add websocket`, handler registry,
  heartbeat and envelope.
- [Migrating v2 → v3](./migration-v2-to-v3.md) — breaking changes and upgrade
  steps for current users.
- [Migrating v1 → v2](./migration-v1-to-v2.md) — **historical** v1→v2 guide;
  read v2→v3 first for current behavior.

## Plugin authors

- [Plugin authoring](./plugin-authoring.md) — plugin API v1 manifest,
  generators, commands, hooks, dependency kinds, context, and testing.
- [Plugin reference fixture](../tests/fixtures/plugins/demo-plugin.js) —
  dependency-free example exercising every plugin surface.

## Contributors

- [Contributing guide](../CONTRIBUTING.md) — setup, commands, PR flow, review
  and release process.
- [Architecture](./architecture.md) — layering, safety layer, wiring engine,
  dependency manifest, plugin layer, template engine, and tests.
- [Coding standards](./coding-standards.md) — naming, CJS rules, JSDoc, error
  handling, lazy paths, generator/test gates.
- [Adding generators](./adding-generators.md) — how to add a generator and
  register its dependencies.
- [Tests README](../tests/README.md) — test layout, hermetic setup, fixtures,
  and commands.
- [Real-project testing rules](./real-project-testing-rules.md) — rules for
  spawning the real CLI against throwaway temp projects.

## Maintainers

- [Releasing](./releasing.md) — versioning, CI release workflow, PR-based
  release flow, and post-release checklist.
- [Changelog](../CHANGELOG.md) — released changes and `[Unreleased]` entries.
- [Code of Conduct](../CODE_OF_CONDUCT.md) — community expectations and
  reporting.
- [Security policy](../SECURITY.md) — supported versions and private
  vulnerability reporting.
- [Pull request template](../.github/PULL_REQUEST_TEMPLATE.md) — PR checklist.
- [Issue templates README](../.github/ISSUE_TEMPLATE/README.md) — issue
  template guidance and security reporting pointer.
