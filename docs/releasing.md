# Releasing rakitin

This document describes the release process, both automated (GitHub Actions)
and the manual fallback.

## Versioning

Semantic Versioning:

- **MAJOR** — breaking changes (e.g. v2.x → v3.0.0).
- **MINOR** — backward-compatible features.
- **PATCH** — backward-compatible bug fixes.

Runtime support: Node.js **`^22.13.0 || >=23.5.0`** (the intersection of
`inquirer@14` and `yargs@18` engine ranges). CI and release workflows run on
**Node 22.x**. The package is **CommonJS-only**: there is no `dist/` build, no
bundler, and no `build` script. `npm publish` runs `prepublishOnly`
(`npm run typecheck`) as a publish gate; there is no build step before it.
Pre-releases use `vX.Y.Z-rc.N` (never published under the stable tag flow).

## Pre-conditions

1. `development` is green: `npm run lint`, `npm run typecheck`, `npm test`,
   and the tree is clean (`git status --porcelain` empty — `npm test` must not
   mutate `package.json`/`package-lock.json`).
2. `CHANGELOG.md` has a completed `[Unreleased]` section moved to the new
   version entry.
3. `package.json` version bumped by the releasing maintainer.
4. `npm pack --dry-run` inspected — the tarball must contain `lib/**`
   (including `lib/templates/**`), `bin`, `types`, `rakitin.schema.json`,
   `docs`, `README.md`, `CHANGELOG.md`, `LICENSE`.

## Automated flow (GitHub Actions)

The canonical release path is pushing a **`v*` tag** to `main` (or the
repository's release branch head):

```bash
git checkout main && git pull
git tag vX.Y.Z
git push origin vX.Y.Z
```

### `Release` workflow (`.github/workflows/release.yml`)

Triggers on pushed tags matching `v*`:

1. Installs dependencies with `npm ci` on **Node 22.x**.
2. Runs `npm run typecheck` (the `prepublishOnly` gate also runs typecheck
   during `npm publish`; no build step exists).
3. Publishes with `npm publish --provenance` using the **`NPM_TOKEN`**
   repository secret (`NODE_AUTH_TOKEN`). Without it, the publish step fails
   safely. Provenance uses GitHub OIDC (`id-token: write`, `contents: write`).
4. Creates a GitHub Release from the tag with auto-generated notes
   (`gh release create "$GITHUB_REF_NAME" --generate-notes ...`) using the
   workflow's GitHub token.

### `Node.js Package` workflow (`.github/workflows/npm-publish.yml`)

Triggers on GitHub Release creation (`on: release`, `types: [created]`):

1. **`build` job** on Node 22.x: `npm ci`, then `npm test`.
2. **`publish-npm` job** (after `build`, Node 22.x): `npm ci`, then
   `npm publish` using `NODE_AUTH_TOKEN: secrets.npm_token`.

Both workflows exist in the repository: `release.yml` is the canonical tag-push
flow, while `npm-publish.yml` responds when a Release is created (including one
created by `release.yml`). Ensure the relevant repository secrets (`NPM_TOKEN`
for `release.yml`; `npm_token` for `npm-publish.yml`) are configured before
relying on the automated paths.

### Verify after tags publish

```bash
npm view rakitin version          # => vX.Y.Z (without the v prefix)
gh release view vX.Y.Z
```

## Manual fallback

If the workflows are not configured (or their secrets are unavailable),
publish from a clean checkout on a machine with npm auth:

```bash
npm publish                       # prepublishOnly runs npm run typecheck; no build step
gh release create vX.Y.Z --generate-notes --title "rakitin vX.Y.Z"
```

## PR-based merge (feature → main)

1. Push the release branch: `git push origin development:release/vX.Y.Z`
2. Create the PR:
   ```bash
   gh pr create --base main --head release/vX.Y.Z \
     --title "release: rakitin vX.Y.Z" --body "See CHANGELOG.md"
   ```
3. Wait for CI (`test`, `lint`, `typecheck`, `smoke`): `gh pr checks --watch`.
4. Merge (maintain history — do not squash if tag parity matters):
   `gh pr merge --merge`
5. Tag and publish as above, then sync back:
   ```bash
   git checkout development && git merge main && git push
   ```

## Recommended branch protection (main)

Enable in **Settings → Branches → Add rule** for `main`:

- [x] Require status checks to pass (select: `test`, `lint`, `typecheck`, `smoke`)
- [x] Require branches to be up to date before merging
- [x] Require a pull request before merging (1 approving review; `CODEOWNERS` auto-requests `@Reinvy`)
- [x] Require signed commits
- [x] Do not allow bypassing the above settings

## Post-release checklist

- [ ] `npm view rakitin version` matches the tag (`vX.Y.Z` → `X.Y.Z`)
- [ ] GitHub Release page exists with notes
- [ ] `development` re-synced with `main`
- [ ] `CHANGELOG.md` `[Unreleased]` section reset/created
- [ ] Announce (issue/discussion) as appropriate
