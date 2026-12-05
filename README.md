# `@linked.cm/maps`

Framework-agnostic map utilities on [MapLibre GL](https://maplibre.org/) and
[PMTiles](https://docs.protomaps.com/pmtiles/): basemap resolution, place palettes, clustering,
choropleths, a globe and a cinematic camera.

```sh
npm install @linked.cm/maps maplibre-gl pmtiles
```

## What is in it

- `createLinkedMap(container, options)`: a MapLibre map wrapper with markers, point picking,
  fit/fly controls, user-move events, live style swaps, a classified place overlay and a
  reusable choropleth with hover.
- `resolveStyle({ styleUrl, pmtilesUrl, palette })`: basemap resolution. Your own style, or
  your own PMTiles archive under the OpenFreeMap cartography, with a key-free fallback.
- `recolorStyle` and colour helpers: recolour a basemap from a palette of theme tokens.
- Pure helpers with no browser dependency: pixel clustering (`clusterByPixels`),
  OpenStreetMap tag classification, place palettes and choropleth expressions. The main entry
  re-exports them; import a subpath (`@linked.cm/maps/cluster`, `/classify`, `/placePalette`,
  `/choropleth`, `/recolor`) to use them without loading MapLibre, on the server for example.
- Subpaths, loaded only when imported:
  - `@linked.cm/maps/globe`: `createImpactGlobe`, a globe with dots;
  - `@linked.cm/maps/cinema`: `createGameBoardStage`, a map stage with scripted camera moves;
  - `@linked.cm/maps/countries`: `COUNTRIES_110M`, Natural Earth 1:110m country outlines.

React components stay in the consuming app: their theme hooks, loading states and domain
overlays are product-specific.

## Use

Import MapLibre's stylesheet once in the client:

```ts
import 'maplibre-gl/dist/maplibre-gl.css';
```

The main entry imports `maplibre-gl`, which needs `window` and WebGL, so load it in the
browser only (a dynamic import when your app renders on the server):

```ts
const { createLinkedMap, resolveStyle } = await import('@linked.cm/maps');
const style = await resolveStyle({ pmtilesUrl, styleUrl });
const map = createLinkedMap(container, { style });
```

Country outlines for a choropleth:

```ts
const { COUNTRIES_110M } = await import('@linked.cm/maps/countries');
map.setChoropleth(COUNTRIES_110M, [{ id: 'PT', value: 72 }], { color: '#00a8b8' });
```

The rendered map must keep a visible OpenStreetMap attribution (ODbL). The wrapper turns
MapLibre's attribution control off and leaves the credit to the app, so it stays legible in
the app's own layout.

## Tiles are the app's, not the package's

The package renders maps; it owns no tiles and names no app's tile server. The app passes its
basemap in:

| Option | Effect |
|---|---|
| `styleUrl` | A full MapLibre style JSON you host. Used as-is, or fetched and recoloured when a `palette` is given. |
| `pmtilesUrl` | Your PMTiles archive (OpenMapTiles schema). The OpenFreeMap `positron` style is fetched and its vector source is pointed at `pmtiles://<pmtilesUrl>`. |
| neither | The key-free OpenFreeMap `positron` style (`https://tiles.openfreemap.org/styles/positron`). |

With `pmtilesUrl`, the archive is probed first with a short range request; if it is
unreachable (network, CORS, storage outage) the map keeps OpenFreeMap's tiles instead of
rendering blank. Glyphs and sprites still come from OpenFreeMap; self-host those too if you
need the map fully offline.

Keep the URLs in the app's configuration, resolved at runtime, so repointing a basemap is one
value and no code change. A self-hosted extract often omits properties OpenFreeMap's tiles
always carry, so whenever `resolveStyle` fetches a style (a `pmtilesUrl` or a `palette` is
given) it guards each numeric comparison in the layer filters with a `has` check: a missing
property means "no match" rather than an expression error.

## `maplibre-gl` and `pmtiles` are peers

Both are `peerDependencies` and stay external to the build. Bundled in, an app that also
installs MapLibre (most do, for the stylesheet) would run two copies: two workers, two
RTL-plugin registries and the duplicate code.

## `"types": "index.d.ts"` is correct

`package.json` declares `"types": "index.d.ts"` and the package has no `index.d.ts`. That is
deliberate: TypeScript applies `typesVersions` (`{"*": {"*": ["lib/esm/*"]}}`) to the `types`
field too, so `index.d.ts` resolves to `lib/esm/index.d.ts`. Writing
`"types": "lib/esm/index.d.ts"` applies the mapping twice and breaks `node10` resolution.
Check a change here with `ts.resolveModuleName` under both `node10` and `bundler`.

## Development

```sh
npm ci
npm run build      # lib/esm: declarations (tsc) and ESM bundles (esbuild)
npm run typecheck
npm test
```

Releases go through [changesets](https://github.com/changesets/changesets): add one with
`npx changeset` in any PR that changes the published package.

## Licence

MIT. Map data © OpenStreetMap contributors (ODbL); country outlines from Natural Earth
(public domain).
