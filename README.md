# `@serve-earth/maps`

Portable, framework-agnostic mapping utilities.

MIT, and the history runs in a circle: this core was extracted FROM Serve into Create Now as
`@_linked/maps`, where it is `private: true` and has never been published. Serve consumed it as a
vendored, lib-only copy with its `src/` stripped — which meant nobody could fix a maps bug from
Serve. This is that source, back under its own roof and publishable.

**Where it belongs eventually:** linked-cm, as `@linked.cm/maps`. The code is generic, which by
Serve plan 047's rule ("open, generic code goes to linked-cm; Serve-proprietary goes to serve-earth")
is linked-cm's. It is here for now because a linked-cm release needs a repo under that org plus an
npm trusted-publisher entry, which are org-admin steps. Moving it later is a rename and a republish —
plan 047 did exactly that for schedule and core.

The package owns the shared MapLibre GL + PMTiles core:

- a resilient MapLibre map wrapper with markers, picking, fit/fly controls,
  themed style recoloring, reusable choropleths, and optional classified
  GeoJSON overlays;
- PMTiles protocol registration and a self-hosted-style/PMTiles resolver with a
  key-free OpenFreeMap fallback;
- globe and cinematic map stages;
- pure clustering, OSM classification, and place-palette helpers.

React components remain in consuming apps because their theme hooks, loading
states, and domain overlays are product-specific. Import MapLibre's stylesheet
once in the consuming client:

```ts
import 'maplibre-gl/dist/maplibre-gl.css';
```

Then load the browser-only core dynamically when SSR is enabled:

```ts
const { createLinkedMap, resolveStyle } = await import('@serve-earth/maps');
const style = await resolveStyle({ pmtilesUrl, styleUrl });
const map = createLinkedMap(container, { style });
```

Country boundaries are a separate subpath so applications only load the data
when needed:

```ts
const { COUNTRIES_110M } = await import('@_linked/maps/countries');
map.setChoropleth(COUNTRIES_110M, [{ id: 'PT', value: 72 }], {
  color: '#00a8b8',
});
```

The rendered map must retain visible OpenStreetMap attribution. The exported
wrapper leaves attribution presentation to the consuming app so it can remain
legible in each product shell.

## `"types": "index.d.ts"` is correct — do not "fix" it

`package.json` declares `"types": "index.d.ts"` and there is no `index.d.ts` in the package. That
is deliberate. `typesVersions: {"*": {"*": ["lib/esm/*"]}}` is applied by TypeScript to the `types`
field as well, so `index.d.ts` resolves to `lib/esm/index.d.ts`.

Writing `"types": "lib/esm/index.d.ts"` applies the mapping a second time and asks for
`lib/esm/lib/esm/index.d.ts`, which **breaks** `node10` resolution. That regression was introduced
once already (by [backlog-072](../../docs/backlog/072-types-field-points-at-a-file-that-does-not-exist.md),
since rewritten to record the correction) and reverted. Verify with `ts.resolveModuleName` under
both `node10` and `bundler`, not by looking for the file on disk.

## The basemap is the APP's, not this package's

This package renders maps. It does not own any. `resolveStyle({ pmtilesUrl, styleUrl })` takes both
from the caller, probes the self-hosted PMTiles with a range request, and falls back to the key-free
OpenFreeMap `positron` basemap if they are unreachable — so a blocked network cannot blank a live map.

That split matters because an app's own basemap is usually enriched with its own data. Serve's is:
`SERVE_PMTILES_URL` (`src/config/mapEnv.ts`), today `https://maps.serve.community/basemap.pmtiles`,
resolved at RUNTIME so repointing it is one value and no code change. `hardenNullComparisons` exists
for exactly this case — a self-hosted extract omits properties OpenFreeMap's tiles always carry, and
an unguarded `[">=", ["get", "admin_level"], 3]` throws on any feature that lacks them.

So: enrich the tiles, keep the renderer generic.

## maplibre-gl and pmtiles are PEERS

They are `peerDependencies`, and the build leaves them external (`--external:`). Bundled in, a
consumer that also installs maplibre — Serve does, and imports its stylesheet directly — runs two
copies: two workers, two RTL-plugin registries, and the duplicate code to go with them. Marking them
external took the published output from 7.8 MB over 42 files to 1.0 MB over 14.
