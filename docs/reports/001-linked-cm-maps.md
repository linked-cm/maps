# 001 · linked-cm/maps: the open `@linked.cm/maps` package

## PR

### Summary

`@serve-earth/maps` becomes `@linked.cm/maps`, an open MIT package released through the
linked-cm pipeline. The repository carries `serve-earth/maps`'s history unchanged; this PR
renames the package and moves its packaging from GitHub Packages to public npm. The source
and tests are untouched, so the public API is the same as `@serve-earth/maps` 0.1.0: a
consumer changes only the import specifier.

### Changes

- `package.json`: name `@linked.cm/maps`; `repository`, `homepage` and `bugs` point at
  `linked-cm/maps`; `publishConfig` is `{ "access": "public" }` (no registry override);
  `@changesets/cli` and `@changesets/changelog-github` added as dev dependencies (the
  release workflow runs them); keywords. Version stays `0.1.0`.
- `.npmrc` removed (it pointed `@serve-earth` at GitHub Packages).
- `.github/workflows/publish.yml` replaced: the GitHub Packages job is gone; the file is now
  the linked-cm caller copied from `linked-cm/calendar` (`publish.yml@v1`). The filename is
  the one npm's trusted-publisher check will validate.
- `.github/workflows/pr.yml` added, copied from `linked-cm/calendar` (`pr.yml@v1`, tests
  required).
- `.changeset/config.json` (GitHub changelog for `linked-cm/maps`, public access) and
  `.changeset/README.md`, same shape as calendar's.
- `README.md` rewritten for the open package: what it exports, the subpaths, how to load it
  in the browser, the tile configuration (`styleUrl` / `pmtilesUrl` / the OpenFreeMap
  default; no app's tile URL), peers, the `types` field note, development and licence.
- `package-lock.json` refreshed with npm 11.20.0 (the `packageManager` pin); every entry
  resolves from `registry.npmjs.org`.
- `LICENSE` (MIT, LINKED contributors) kept as is.

No changeset: this is the first publish, at `0.1.0`. That follows `linked-cm/calendar`,
whose stand-up commit (`08f4043`) set `0.1.0` with no changeset, and whose first pipeline
release (0.1.1) came from a later changeset. With no pending changeset, the publish workflow
skips the version PR and publishes the version in `package.json`. The PR check will post its
changeset reminder; it is a warning, not a gate.

### Verification

Local, Node 24.22.0, npm 11.20.0 for the install:

| Command | Result | Time (real) |
|---|---|---|
| `npm ci --legacy-peer-deps` | 116 packages, exit 0 | 3.20 s |
| `npm run build` | exit 0, `lib/esm` written | 0.96 s |
| `npm run typecheck` | exit 0, no errors | 0.66 s |
| `npm test` | 3 files, 9/9 passed | 1.41 s |
| `npm pack --dry-run` | `@linked.cm/maps@0.1.0`, 41 files, 266.9 kB packed / 931.0 kB unpacked | 0.25 s |

```
Test Files  3 passed (3)
     Tests  9 passed (9)
```

The tarball holds `LICENSE`, `README.md`, `package.json` and `lib/esm/**` only:
`lib/esm/index.js` and `lib/esm/index.d.ts` are in it; no `src/`, no `tests/`.

Also checked: `git diff main -- src tests scripts tsconfig*.json vitest.config.ts` is empty
(API unchanged); the helper subpaths (`cluster`, `classify`, `placePalette`, `choropleth`,
`recolor`) and their chunks do not import `maplibre-gl` or `pmtiles`, as the README says
(`grep` over `lib/esm`, and `import('./lib/esm/cluster.js')` in Node).

CI (`gh pr checks 2`): `checks / Build & Test` pass (21 s, the required check);
`checks / Check for changeset` pass (7 s).

### Deviations

- Branch protection on `main` was set to match `linked-cm/calendar` (pull request required,
  0 approvals, required check `checks / Build & Test`, applies to admins, no force pushes or
  deletions). Not listed in the sub-plan; it is the linked-cm standing rule (PR-only `main`)
  and the release workflow expects it.

### Follow-ups

- **First npm publish (owner or René):** on merge, `publish.yml` runs. There is no trusted
  publisher for a package that does not exist yet, so OIDC fails and the workflow stages
  `0.1.0` with the org's stage-only token; approve it with 2FA (`npm stage approve <id>`,
  the id is in the run summary, or npmjs.com → Staged Packages). Then register the trusted
  publisher on npmjs.com for `@linked.cm/maps`: owner `linked-cm`, repo `maps`, workflow
  `publish.yml`, so later releases publish without approval. If staging a brand-new name is
  refused, publish `0.1.0` once by hand from merged `main` (`npm ci && npm run build &&
  npm publish --access public`), as calendar's and irlcg's `0.1.0` were. Home: plan 059
  step 1g.
- **Release App access (owner):** the workflow's token comes from the org release App. If
  that App is installed on selected repositories only, add `maps` to it before merging.
  Home: plan 059 step 1g.
- **Serve** moves `@serve-earth/maps` → `@linked.cm/maps` (import specifier only). Home:
  plan 059 step 4a.
- **Create Now** `packages/maps` → `@linked.cm/maps`, offered to René as a PR. Home: plan 059,
  maps sub-plan "Later".
- **serve-earth/maps** archived once Serve is off it (owner confirms). Home: maps sub-plan
  "Later".
- **Small, not done here:** `scripts/generate-countries.mjs` still defaults its output to the
  monorepo path `packages/maps/src/countries110m.generated.ts`; `src/index.ts` comments still
  say `@_linked/maps`; `.npmignore` is redundant next to `files`. Home:
  [docs/backlog/001-follow-ups.md](../backlog/001-follow-ups.md), next patch release.
- **AGENTS.md** as in calendar is not added. Renovate is already active on the repo through
  the org (its Dependency Dashboard is issue #1). Home: this repo, when wanted.

## Details

### Repository and history

- `gh repo create linked-cm/maps --public --description "MapLibre + PMTiles utilities: basemap
  resolution, place palettes, clustering, choropleth, globe and camera"` succeeded (the org lets
  members create public repositories).
- `serve-earth/maps` `main` is a single commit, `331f7d4` (`feat: @serve-earth/maps 0.1.0 — the
  map core, with source, publishable`). It was pushed unchanged as `linked-cm/maps` `main`. The
  canonical clone `/Volumes/LIGHT/serve-earth/main/maps` was only fetched and read; its branch
  and its remote were not changed.
- History check before the push (`git log -p`, all files): no tokens, keys or passwords. The
  only URLs are npm/GitHub registry and repository URLs, OpenFreeMap's public style, the public
  `maps.serve.community` tile address in the old README (removed by this PR), and a session link
  in the commit trailer. The workflow and `.npmrc` reference `NODE_AUTH_TOKEN` /
  `secrets.GITHUB_TOKEN` by name only. Nothing proprietary: the code is the MIT source Create Now
  also holds.
- The org secrets the publish caller names (`NPM_AUTH_TOKEN`, `RELEASE_APP_ID`,
  `RELEASE_APP_PRIVATE_KEY`) are visible to `linked-cm/maps`
  (`GET repos/linked-cm/maps/actions/organization-secrets`).

### How the release will run

`linked-cm/.github` `publish.yml@v1`: install, build, `changesets/action`. With no changeset
pending it goes to the publish step: skip if `name@version` is on npm or already staged; try
OIDC `npm publish --provenance`; on an auth failure (E404 for a new scoped name) stage with
`npm stage publish` and print the approve command. Calendar and irlcg 0.1.0 were published at
their stand-up commits, outside the pipeline; messaging, safety and matrix got a
`0.0.0-stage` placeholder first, then their first real version through the pipeline.

### Phase (tasks)

One phase, as sized in the sub-plan.

1. Create the repo; stop if refused. Validation: `gh repo view linked-cm/maps` public.
2. Check the source history for secrets or private URLs; stop if any. Validation: grep of
   `git log -p` reviewed.
3. Push `main`; protect it like calendar. Validation: `main` = `331f7d4`; protection read back.
4. Branch `claude/linked-cm-maps`: package rename and packaging changes above. Validation:
   source diff empty; lockfile resolves only from npmjs.
5. Landing gate: `npm ci`, build, typecheck, test, `npm pack --dry-run`, timed. Validation:
   table above.
6. Report, push, PR into `main`, `gh pr checks` green. Not merged.

### Facts for future agents

- `"types": "index.d.ts"` with no such file is intentional (see README); do not "fix" it.
- `maplibre-gl` and `pmtiles` are peers and external to the esbuild bundle; keep both.
- `linkedPackage: true` is kept from the source package; the package has no ontologies and no
  `@_linked` dependency, so it is independent of the core 3 upgrade.
