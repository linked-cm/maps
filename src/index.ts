import maplibregl, { type Map as MLMap, type Marker, type StyleSpecification, type LayerSpecification } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import { recolorStyle, type MapPalette } from './recolor.js';
import {
  choroplethOpacityExpression,
  type ChoroplethDatum,
  type ChoroplethHover,
  type ChoroplethOptions,
} from './choropleth.js';

export { recolorStyle, mix, lighten, darken, luminance, isDark, type MapPalette } from './recolor.js';
export * from './classify.js';
export * from './cluster.js';
export * from './placePalette.js';
export * from './choropleth.js';

// @_linked/maps — a tiny framework-agnostic wrapper over MapLibre GL + the PMTiles
// protocol: MapLibre rendering + PMTiles static tiles + OpenStreetMap data. No
// React and no host-app types; consuming apps own their UI wrapper and theme.
//
// IMPORTANT: this module statically imports `maplibre-gl`, which needs `window`/WebGL — so it must only be
// loaded on the CLIENT (the React wrapper dynamic-imports it inside an effect; it never enters the SSR run).

export interface LngLat {
  lng: number;
  lat: number;
}
export interface MapMarker {
  id: string;
  at: LngLat;
  color?: string;
  label?: string;
  big?: boolean;
}
export type MapTheme = 'light' | 'dark';

export interface MapBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface LinkedMapHandle {
  setMarkers(markers: MapMarker[]): void;
  /** anchorY: where the target lands vertically as a fraction of the container (0.5 = center,
   *  0.25 = a quarter from the top — centered in the area above a bottom card rail). */
  flyTo(at: LngLat, zoom?: number, opts?: { anchorY?: number }): void;
  fitTo(points: LngLat[], padding?: number | { top: number; bottom: number; left: number; right: number }): void;
  /** The current viewport, as plain lat/lng bounds. */
  getBounds(): MapBounds;
  /** Fires after a USER pan/zoom settles — never after programmatic flyTo/fitTo moves. This is the
   *  "search this area" signal: the host shows its re-query affordance only on real gestures. */
  onUserMove(cb: (bounds: MapBounds) => void): () => void;
  setTheme(theme: MapTheme): void;
  /** Swap the whole style live (e.g. a theme switch) — diffed, so only paint changes; markers persist. */
  setStyle(style: string | StyleSpecification): void;
  /** Re-measure the container — call after the map's box changes size (e.g. an overlay finishes animating
   *  in), or MapLibre can paint blank because it initialized at 0×0. */
  resize(): void;
  /** Force the map to re-measure and paint a frame — fixes a map mounted into an already-sized container
   *  that stalls blank until something nudges the render loop. */
  repaint(): void;
  onMarkerClick(cb: (id: string) => void): () => void;
  /** Enable meetup-point picking: a map click drops (or moves) a single draggable pin and reports its
   *  coord; dragging the pin reports too. Returns a disposer that disables picking and removes the pin.
   *  The pick pin is independent of `setMarkers` — clearing markers never removes it. */
  enablePicking(opts: { onPick: (at: LngLat) => void; color?: string }): () => void;
  /** Programmatically place/move the pick pin, or clear it with `null`. */
  setPickPoint(at: LngLat | null): void;
  /** Overlay a classified place extract (plan 034) ON TOP of the basemap: a `place` GeoJSON source +
   *  the categorized `place-*` layers, so a campus renders in the accurate, categorized idiom at zoom.
   *  `icons` are POI badge sprites the map draws (name/glyph/color) so symbol layers can reference them.
   *  Safe to call before the style finishes loading (defers to idle). Re-call to re-theme the overlay. */
  setPlaceOverlay(data: unknown, layers: LayerSpecification[], icons?: { name: string; glyph: string; color: string }[]): void;
  clearPlaceOverlay(): void;
  /** Show/hide a toggleable overlay layer group (by each place layer's metadata.group, e.g. 'transit'). */
  setPlaceGroupVisible(group: string, visible: boolean): void;
  /** Add a reusable country/region intensity overlay. Values are joined to the
   *  GeoJSON through `options.idProperty` and rendered darker as they approach 100. */
  setChoropleth(data: unknown, values: ChoroplethDatum[], options: ChoroplethOptions): void;
  clearChoropleth(): void;
  /** Hover events include map-relative coordinates so the host can render its
   *  own accessible, theme-aware tooltip. A null value clears the tooltip. */
  onChoroplethHover(cb: (hover: ChoroplethHover | null) => void): () => void;
  destroy(): void;
}

export interface LinkedMapOptions {
  center?: LngLat;
  zoom?: number;
  theme?: MapTheme;
  interactive?: boolean;
  /** A MapLibre style — a URL string OR a resolved StyleSpecification (see `resolveStyle`). Default =
   *  the key-free OpenFreeMap basemap; production can use self-hosted PMTiles through configuration. */
  style?: string | StyleSpecification;
}

// Dev/staging basemap: OpenFreeMap `positron` — a genuinely free, key-free, street-level OSM vector style
// (clean light cartography that de-emphasizes commercial POIs, per WP27 §8, and reads well under
// colored overlays). Production can swap this for a PMTiles-backed style on
// Cloudflare R2 using `styleUrl`/`pmtilesUrl` without changing application code.
const DEFAULT_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const DEFAULT_CENTER: LngLat = { lng: 0, lat: 20 };

// Quick reachability probe (range request — also validates CORS) with a short timeout. Used to decide
// whether to use the self-hosted PMTiles or fall back to the dev basemap, so a blocked network can't blank
// the map live. Returns false on any error/timeout.
async function pmtilesReachable(url: string): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-16' }, signal: ctrl.signal });
    clearTimeout(t);
    return res.ok || res.status === 206;
  } catch {
    return false;
  }
}

// Comparison expressions TYPE-ASSERT their operands: a filter like [">=", ["get", "admin_level"], 3]
// throws "Expected value to be of type number, but found null instead" whenever a tile feature lacks
// the property (our self-hosted PMTiles omit some that OpenFreeMap's tiles always carry). A missing
// property should simply mean the feature doesn't match — guard each comparison with ["has", prop].
const CMP_OPS = new Set(['<', '<=', '>', '>=']);
function hardenNullComparisons(node: unknown): unknown {
  if (!Array.isArray(node)) return node;
  const out = node.map(hardenNullComparisons) as unknown[];
  if (typeof out[0] === 'string' && CMP_OPS.has(out[0])) {
    const getArg = out.slice(1).find((a) => Array.isArray(a) && a[0] === 'get') as [string, string] | undefined;
    if (getArg) return ['all', ['has', getArg[1]], out];
  }
  return out;
}
function hardenStyleFilters(style: StyleSpecification): StyleSpecification {
  for (const layer of style.layers ?? []) {
    const l = layer as { filter?: unknown };
    if (l.filter) l.filter = hardenNullComparisons(l.filter);
  }
  return style;
}

let pmtilesRegistered = false;
function ensurePmtilesProtocol(): void {
  if (pmtilesRegistered) return;
  const protocol = new Protocol();
  maplibregl.addProtocol('pmtiles', protocol.tile);
  pmtilesRegistered = true;
}

// Resolve the basemap style (async — may fetch). Three cases, in priority:
//   1. an explicit `styleUrl` (a full MapLibre style JSON you host, e.g. on R2) → used as-is;
//   2. a `pmtilesUrl` (your self-hosted PMTiles archive on R2, planetiler/OpenMapTiles schema) → we take
//      the OpenFreeMap `positron` style and swap its vector tile SOURCE to `pmtiles://<your-url>`, keeping
//      the same cartography while serving tiles from YOUR storage (WP27 §4 self-host);
//   3. nothing → the OpenFreeMap dev basemap.
// Glyphs/sprites still load from OpenFreeMap in case 2 — self-host those too for full offline (WP27 §7).
export async function resolveStyle(opts: { styleUrl?: string; pmtilesUrl?: string; palette?: MapPalette } = {}): Promise<string | StyleSpecification> {
  const { styleUrl, pmtilesUrl, palette } = opts;
  // 1. explicit full style URL. Without a palette, use it as-is; with one, fetch + recolor it.
  if (styleUrl) {
    if (!palette) return styleUrl;
    const s = hardenStyleFilters((await fetch(styleUrl).then((r) => r.json())) as StyleSpecification);
    return recolorStyle(s, palette);
  }
  // 2/3. base = OpenFreeMap positron JSON; optionally swap the vector SOURCE to self-hosted PMTiles.
  //   No palette + no pmtiles → return the URL (MapLibre fetches; cheapest path, unchanged behavior).
  if (!pmtilesUrl && !palette) return DEFAULT_STYLE;
  const style = hardenStyleFilters((await fetch(DEFAULT_STYLE).then((r) => r.json())) as StyleSpecification);
  // Demo/robustness safety net: only swap to PMTiles if reachable (a hijacking/blocking network, a CORS
  // miss, an R2 hiccup falls back to OpenFreeMap tiles so the map NEVER blanks). Short timeout.
  if (pmtilesUrl && (await pmtilesReachable(pmtilesUrl))) {
    ensurePmtilesProtocol();
    for (const key of Object.keys(style.sources)) {
      const src = style.sources[key] as { type?: string };
      if (src.type === 'vector') {
        style.sources[key] = { type: 'vector', url: `pmtiles://${pmtilesUrl}`, attribution: '© OpenStreetMap contributors' } as never;
      }
    }
  }
  return palette ? recolorStyle(style, palette) : style;
}

function pinElement(m: MapMarker): HTMLDivElement {
  const el = document.createElement('div');
  const size = m.big ? 22 : 15;
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${m.color || '#3b82f6'};border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.45);cursor:pointer;box-sizing:border-box`;
  if (m.label) el.title = m.label;
  return el;
}

export function createLinkedMap(container: HTMLElement, opts: LinkedMapOptions = {}): LinkedMapHandle {
  const center = opts.center ?? DEFAULT_CENTER;
  const map: MLMap = new maplibregl.Map({
    container,
    style: opts.style ?? DEFAULT_STYLE,
    center: [center.lng, center.lat],
    zoom: opts.zoom ?? 11,
    interactive: opts.interactive ?? true,
    attributionControl: false, // the host renders a consistent, always-visible
    // OpenStreetMap credit. ODbL requires attribution on every rendered map.
  });

  // Test escape hatch: headless browsers can't complete a real drag gesture (pointer-capture gaps),
  // so verification scripts reach the raw map here to fire camera events. Not part of the public API.
  (container as unknown as { __map: MLMap }).__map = map;

  // Kick the render loop the moment the STYLE actually loads (and again on the
  // first idle). Wall-clock repaint pulses in hosts miss under slow dev
  // transforms — the style can finish loading seconds after mount, with the
  // loop stalled and `idle` (which deferred overlays wait on) never firing
  // until a user gesture. Event-driven pulses make first paint reliable.
  map.once('load', () => {
    map.resize();
    map.triggerRepaint();
  });
  map.once('styledata', () => map.triggerRepaint());

  let markers: Marker[] = [];
  let clickCb: ((id: string) => void) | undefined;
  let userMoveCb: ((b: MapBounds) => void) | undefined;
  // Distinguishes our own camera animations from user gestures: flyTo/fitTo raise the flag; their own
  // moveend lowers it. Every OTHER settled camera change (drag, pinch, wheel, double-click, keyboard)
  // is the user's — one moveend each, exactly when it settles.
  let programmatic = false;

  const bounds = (): MapBounds => {
    const b = map.getBounds();
    return { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
  };
  map.on('moveend', () => {
    if (programmatic) {
      programmatic = false;
      return;
    }
    userMoveCb?.(bounds());
  });

  const clear = () => {
    for (const mk of markers) mk.remove();
    markers = [];
  };

  // Meetup-point picking: a single draggable pin, independent of the marker set. `picking` gates the
  // map-click handler so tapping only drops a pin in select-mode (never during normal browsing).
  let pickMarker: Marker | undefined;
  let pickCb: ((at: LngLat) => void) | undefined;
  let pickColor = '#ef4444';
  let picking = false;
  const placePick = (at: LngLat) => {
    if (!pickMarker) {
      const el = pinElement({ id: '__pick', at, color: pickColor, big: true, label: 'Meetup point' });
      pickMarker = new maplibregl.Marker({ element: el, anchor: 'bottom', draggable: true }).setLngLat([at.lng, at.lat]).addTo(map);
      pickMarker.on('dragend', () => {
        const l = pickMarker!.getLngLat();
        pickCb?.({ lng: l.lng, lat: l.lat });
      });
    } else {
      pickMarker.setLngLat([at.lng, at.lat]);
    }
  };
  map.on('click', (e) => {
    if (!picking) return;
    const at = { lng: e.lngLat.lng, lat: e.lngLat.lat };
    placePick(at);
    pickCb?.(at);
  });

  // Categorized place overlay (plan 034) — a `place` GeoJSON source + `place-*` layers on top of the
  // basemap. Kept in refs so it can be re-applied after a theme re-style rebuilds the base style.
  let placeData: unknown | undefined;
  let placeLayers: LayerSpecification[] | undefined;
  let placeIcons: { name: string; glyph: string; color: string }[] = [];
  const placeGroupState = new Map<string, boolean>(); // host's group on/off choices (persist across re-styles)
  let placeHooked = false;
  // draw a POI badge — a white disc with a colored ring + the emoji glyph — and register it as a map image
  // (canvas so no external sprite sheet; survives the base-style sprite). Re-added after every re-style.
  const ensureIcons = () => {
    for (const ic of placeIcons) {
      if (map.hasImage(ic.name)) continue;
      const s = 44;
      const cv = document.createElement('canvas');
      cv.width = cv.height = s;
      const g = cv.getContext('2d');
      if (!g) continue;
      g.beginPath();
      g.arc(s / 2, s / 2, s / 2 - 3, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = ic.color;
      g.stroke();
      g.font = '22px system-ui, "Apple Color Emoji", "Segoe UI Emoji"';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(ic.glyph, s / 2, s / 2 + 1);
      const img = g.getImageData(0, 0, s, s);
      map.addImage(ic.name, { width: s, height: s, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
    }
  };
  const removePlace = () => {
    for (const l of map.getStyle()?.layers ?? []) if (l.id.startsWith('place-') && map.getLayer(l.id)) map.removeLayer(l.id);
    if (map.getSource('place')) map.removeSource('place');
  };
  const applyPlace = () => {
    if (!placeData || !placeLayers) return;
    removePlace();
    ensureIcons();
    map.addSource('place', { type: 'geojson', data: placeData as never });
    for (const l of placeLayers) {
      map.addLayer(l);
      // honor host toggles: a group turned off stays off across re-applies (theme switches keep your choices)
      const group = (l.metadata as { group?: string } | undefined)?.group;
      if (group && placeGroupState.has(group)) map.setLayoutProperty(l.id, 'visibility', placeGroupState.get(group) ? 'visible' : 'none');
    }
    map.triggerRepaint(); // paint the just-added overlay (the render loop may be idle)
  };

  // Generic choropleth overlay. Domain-specific calculation and tooltip UI stay
  // in the consuming app; this package owns only the GeoJSON rendering + hover.
  const CHOROPLETH_SOURCE = 'linked-choropleth';
  const CHOROPLETH_FILL = 'linked-choropleth-fill';
  const CHOROPLETH_HOVER_FILL = 'linked-choropleth-hover-fill';
  const CHOROPLETH_HOVER_LINE = 'linked-choropleth-hover-line';
  let choroplethData: unknown | undefined;
  let choroplethValues: ChoroplethDatum[] = [];
  let choroplethOptions: ChoroplethOptions | undefined;
  let choroplethHoverCb: ((hover: ChoroplethHover | null) => void) | undefined;
  let choroplethHooked = false;
  let choroplethEventsHooked = false;

  const removeChoropleth = () => {
    if (map.getLayer(CHOROPLETH_HOVER_LINE)) map.removeLayer(CHOROPLETH_HOVER_LINE);
    if (map.getLayer(CHOROPLETH_HOVER_FILL)) map.removeLayer(CHOROPLETH_HOVER_FILL);
    if (map.getLayer(CHOROPLETH_FILL)) map.removeLayer(CHOROPLETH_FILL);
    if (map.getSource(CHOROPLETH_SOURCE)) map.removeSource(CHOROPLETH_SOURCE);
  };

  const applyChoropleth = () => {
    if (!choroplethData || !choroplethOptions) return;
    removeChoropleth();
    const idProperty = choroplethOptions.idProperty ?? 'code';
    const color = choroplethOptions.color;
    const firstSymbol = map.getStyle()?.layers?.find((layer) => layer.type === 'symbol')?.id;
    map.addSource(CHOROPLETH_SOURCE, { type: 'geojson', data: choroplethData as never });
    map.addLayer({
      id: CHOROPLETH_FILL,
      type: 'fill',
      source: CHOROPLETH_SOURCE,
      paint: {
        'fill-color': color,
        'fill-opacity': choroplethOpacityExpression(choroplethValues, choroplethOptions),
        'fill-outline-color': color,
      },
    } as never, firstSymbol);
    map.addLayer({
      id: CHOROPLETH_HOVER_FILL,
      type: 'fill',
      source: CHOROPLETH_SOURCE,
      filter: ['==', ['get', idProperty], ''],
      paint: {
        'fill-color': color,
        'fill-opacity': 0.22,
      },
    } as never, firstSymbol);
    map.addLayer({
      id: CHOROPLETH_HOVER_LINE,
      type: 'line',
      source: CHOROPLETH_SOURCE,
      filter: ['==', ['get', idProperty], ''],
      paint: {
        'line-color': color,
        'line-opacity': choroplethOptions.outlineOpacity ?? 0.95,
        'line-width': 2.5,
      },
    } as never, firstSymbol);
    map.triggerRepaint();

    if (!choroplethEventsHooked) {
      choroplethEventsHooked = true;
      map.on('mousemove', CHOROPLETH_FILL, (event) => {
        const feature = event.features?.[0];
        const featureId = feature?.properties?.[choroplethOptions?.idProperty ?? 'code'];
        const datum = choroplethValues.find(({ id }) => id === featureId);
        if (!datum) {
          const emptyFilter = ['==', ['get', choroplethOptions?.idProperty ?? 'code'], ''] as never;
          map.setFilter(CHOROPLETH_HOVER_FILL, emptyFilter);
          map.setFilter(CHOROPLETH_HOVER_LINE, emptyFilter);
          choroplethHoverCb?.(null);
          return;
        }
        map.getCanvas().style.cursor = 'pointer';
        const hoverFilter = ['==', ['get', choroplethOptions?.idProperty ?? 'code'], datum.id] as never;
        map.setFilter(CHOROPLETH_HOVER_FILL, hoverFilter);
        map.setFilter(CHOROPLETH_HOVER_LINE, hoverFilter);
        choroplethHoverCb?.({ datum, point: { x: event.point.x, y: event.point.y } });
      });
      map.on('mouseleave', CHOROPLETH_FILL, () => {
        map.getCanvas().style.cursor = '';
        if (map.getLayer(CHOROPLETH_HOVER_FILL)) {
          const emptyFilter = ['==', ['get', choroplethOptions?.idProperty ?? 'code'], ''] as never;
          map.setFilter(CHOROPLETH_HOVER_FILL, emptyFilter);
          map.setFilter(CHOROPLETH_HOVER_LINE, emptyFilter);
        }
        choroplethHoverCb?.(null);
      });
    }
  };
  const setMarkers = (list: MapMarker[]) => {
    clear();
    for (const m of list) {
      const el = pinElement(m);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        clickCb?.(m.id);
      });
      markers.push(new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([m.at.lng, m.at.lat]).addTo(map));
    }
  };

  return {
    setMarkers,
    flyTo: (at, zoom, opts) => {
      programmatic = true;
      // offset shifts where the target renders relative to the container center: negative y → above
      // center. anchorY 0.25 → the pin sits a quarter from the top (clear of a bottom rail).
      const anchorY = opts?.anchorY ?? 0.5;
      const offset: [number, number] = [0, (anchorY - 0.5) * map.getContainer().clientHeight];
      map.flyTo({ center: [at.lng, at.lat], zoom: zoom ?? map.getZoom(), offset });
    },
    fitTo: (points, padding = 48) => {
      if (!points.length) return;
      programmatic = true;
      const b = new maplibregl.LngLatBounds([points[0].lng, points[0].lat], [points[0].lng, points[0].lat]);
      for (const p of points) b.extend([p.lng, p.lat]);
      // fitBounds THROWS if padding exceeds the container — scale asymmetric padding down on small maps
      let pad = padding;
      if (typeof pad === 'object') {
        const { clientHeight: h, clientWidth: w } = map.getContainer();
        if (h && pad.top + pad.bottom > h * 0.8) {
          const k = (h * 0.8) / (pad.top + pad.bottom);
          pad = { ...pad, top: pad.top * k, bottom: pad.bottom * k };
        }
        if (w && pad.left + pad.right > w * 0.8) {
          const k = (w * 0.8) / (pad.left + pad.right);
          pad = { ...pad, left: pad.left * k, right: pad.right * k };
        }
      }
      map.fitBounds(b, { padding: pad, maxZoom: 14, duration: 0 });
    },
    getBounds: bounds,
    onUserMove: (cb) => {
      userMoveCb = cb;
      return () => {
        if (userMoveCb === cb) userMoveCb = undefined;
      };
    },
    setTheme: (_theme) => {
      // Light/dark is now expressed through the full themed style (see setStyle + the app's themeToMapPalette).
    },
    setStyle: (style) => map.setStyle(style as StyleSpecification, { diff: true }),
    resize: () => {
      // resize() fires its own movestart/moveend (MapLibre re-centers) — a container resize is not a
      // user gesture, so it must not raise the "search this area" signal.
      programmatic = true;
      map.resize();
    },
    repaint: () => {
      map.resize();
      map.triggerRepaint();
    },
    onMarkerClick: (cb) => {
      clickCb = cb;
      return () => {
        if (clickCb === cb) clickCb = undefined;
      };
    },
    enablePicking: ({ onPick, color }) => {
      picking = true;
      pickCb = onPick;
      if (color) pickColor = color;
      return () => {
        picking = false;
        pickCb = undefined;
        pickMarker?.remove();
        pickMarker = undefined;
      };
    },
    setPickPoint: (at) => {
      if (at) placePick(at);
      else {
        pickMarker?.remove();
        pickMarker = undefined;
      }
    },
    setPlaceOverlay: (data, layers, icons) => {
      placeData = data;
      placeLayers = layers;
      if (icons) placeIcons = icons;
      if (map.isStyleLoaded()) applyPlace();
      else map.once('idle', applyPlace);
      // a theme re-style rebuilds the style from scratch and drops added layers. `idle` fires after every
      // render settles (incl. after a restyle), so re-adding the overlay there whenever it's missing makes
      // it survive theme switches + the mount re-style race, regardless of event ordering.
      if (!placeHooked) {
        placeHooked = true;
        map.on('idle', () => {
          if (placeData && !map.getSource('place')) applyPlace();
        });
      }
    },
    clearPlaceOverlay: () => {
      placeData = undefined;
      placeLayers = undefined;
      removePlace();
    },
    setPlaceGroupVisible: (group, visible) => {
      placeGroupState.set(group, visible);
      const vis = visible ? 'visible' : 'none';
      for (const l of map.getStyle()?.layers ?? []) {
        if (l.id.startsWith('place-') && (l.metadata as { group?: string } | undefined)?.group === group && map.getLayer(l.id)) {
          map.setLayoutProperty(l.id, 'visibility', vis);
        }
      }
    },
    setChoropleth: (data, values, options) => {
      choroplethData = data;
      choroplethValues = values;
      choroplethOptions = options;
      if (map.isStyleLoaded()) applyChoropleth();
      else map.once('idle', applyChoropleth);
      if (!choroplethHooked) {
        choroplethHooked = true;
        map.on('idle', () => {
          if (choroplethData && !map.getSource(CHOROPLETH_SOURCE)) applyChoropleth();
        });
      }
    },
    clearChoropleth: () => {
      choroplethData = undefined;
      choroplethValues = [];
      choroplethHoverCb?.(null);
      removeChoropleth();
    },
    onChoroplethHover: (cb) => {
      choroplethHoverCb = cb;
      return () => {
        if (choroplethHoverCb === cb) choroplethHoverCb = undefined;
      };
    },
    destroy: () => {
      clear();
      pickMarker?.remove();
      map.remove();
    },
  };
}

/** Backward-compatible aliases for consumers migrating from Serve's original local core. */
export type ServeMapHandle = LinkedMapHandle;
export type ServeMapOptions = LinkedMapOptions;
export const createServeMap = createLinkedMap;
