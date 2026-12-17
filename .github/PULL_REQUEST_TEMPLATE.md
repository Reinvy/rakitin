## Summary

Brief description of what changed and why.

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Documentation
- [ ] Refactor
- [ ] Tests
- [ ] Chore / CI

## Related issues

- Closes #
- Related to #

## Checklist

- [ ] Read [CONTRIBUTING.md](../CONTRIBUTING.md) and [docs/coding-standards.md](../docs/coding-standards.md)
- [ ] PR targets the `development` branch
- [ ] `npm run lint` passes
- [ ] `npm run typecheck` passes
- [ ] `npm test` passes and leaves the git tree clean
- [ ] `npm run test:real-project` passes (required when CLI/E2E paths changed)
- [ ] `npm pack --dry-run` checked (when package files/exports change)
- [ ] Docs updated where needed (`README.md`, `docs/cli-reference.md`, `docs/library-api.md`, `docs/configuration.md`)
- [ ] `CHANGELOG.md` updated under `[Unreleased]` with Conventional Commit style
- [ ] Tests added/updated for behavior changes

## Testing

Commands run and results:

```text
npm run lint
npm run typecheck
npm test
```

## Breaking changes

- Conventional Commit style used (e.g. `feat(cli):`, `fix(safety):`, `refactor(commands):`, `feat(plugin):`, `chore!:`):
- Breaking change description / `BREAKING CHANGE:` / migration path:
  - None, or describe the breaking change and migration steps here.
