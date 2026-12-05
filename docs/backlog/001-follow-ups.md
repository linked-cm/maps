# 001 · Follow-ups from standing up @linked.cm/maps

Small items left over from report [001](../reports/001-linked-cm-maps.md). None of them changes
the public API. Ship them together in the next patch release, with a changeset.

- `scripts/generate-countries.mjs` still writes to the monorepo path
  `packages/maps/src/countries110m.generated.ts` by default. In this repo the default should be
  `src/countries110m.generated.ts`.
- Comments in `src/index.ts` still call the package `@_linked/maps`. They should say
  `@linked.cm/maps`.
- `.npmignore` does nothing because `package.json` `files` already limits the tarball to `lib`,
  `README.md` and `LICENSE`. Remove it.
