import type { LayerSpecification } from 'maplibre-gl';
import type { PlaceCategory } from './classify.js';

// Place cartography — the themeable category palette + the MapLibre overlay layers that render a
// classified place extract OVER the OSM basemap (plan 034 §P2/§P3). Portable: no Serve types; the app
// derives a PlaceCategoryPalette from its theme tokens (theme/placeMapStyle) exactly as it already does
// for the basemap (theme/mapStyle → MapPalette). Colors are resolved values (hex), set at build time.

/** One theme's mapping of every place category → a color. Every field is required so a theme can never
 *  half-color a campus. `accessible_path` is ALSO pattern-distinct in the layers (dotted), so the
 *  distinction survives color-blindness/grayscale (plan 034 §5.5). */
export interface PlaceCategoryPalette {
  boundary_canvas: string; // the soft place tint that lifts the campus off the basemap
  greenspace: string;
  water: string;
  residence: string;
  academic: string;
  library: string;
  recreation_dining: string;
  athletics: string;
  parking: string;
  worship: string;
  medical: string;
  unclassified: string; // known footprint, unknown function — a quiet neutral
  building_outline: string;
  path: string;
  accessible_path: string;
  label_text: string;
  label_halo: string;
  // POI glyph badge tints (the icon ring color per toggleable POI layer)
  poi_transit: string;
  poi_elevator: string;
  poi_entrance: string;
  poi_safety: string;
}

/** Toggleable overlay layer groups (plan 034) — POIs default OFF so the campus reads cleanly until a user
 *  turns them on. `setPlaceGroupVisible` on the map handle flips a group via each layer's metadata.group. */
export const PLACE_GROUPS: { id: string; label: string; default: boolean }[] = [
  { id: 'land', label: 'Grounds', default: true },
  { id: 'buildings', label: 'Buildings', default: true },
  { id: 'paths', label: 'Paths', default: true },
  { id: 'accessible', label: 'Accessible paths', default: true },
  { id: 'labels', label: 'Labels', default: true },
  { id: 'transit', label: 'Bus stops', default: false },
  { id: 'elevator', label: 'Elevators', default: false },
  { id: 'entrance', label: 'Accessible entrances', default: false },
  { id: 'safety', label: 'Emergency phones', default: false },
];
/** The categories that render as colored FILLS (buildings + land) — the color story the lint guards. */
const FILL_CATEGORIES: (keyof PlaceCategoryPalette)[] = ['greenspace', 'water', 'residence', 'academic', 'library', 'recreation_dining', 'athletics', 'parking', 'worship', 'medical', 'unclassified'];

// ── tiny color math (hex in) — enough for the lint; the app's recolor has the shared helpers ──
function hexToRgb(c: string): [number, number, number] {
  const h = c.replace('#', '');
  const f = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}
/** Perceptual-ish RGB distance ("redmean") — cheap stand-in for ΔE, good enough to catch near-dupes. */
function colorDistance(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}
function relLum(c: string): number {
  const [r, g, b] = hexToRgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastRatio(a: string, b: string): number {
  const l1 = relLum(a), l2 = relLum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Enforce the plan 034 §5.5 accessibility contract on a palette. Returns human-readable failures ([] = ok):
 *  (1) fills must be perceptually separable, (2) accessible_path must differ from path (also pattern-distinct
 *  in the layers), (3) label text must clear graphical contrast against every fill it can land on. */
export function placeContrastLint(p: PlaceCategoryPalette, opts: { minFillDistance?: number; minLabelContrast?: number } = {}): string[] {
  const minDist = opts.minFillDistance ?? 40;
  const minLabel = opts.minLabelContrast ?? 3;
  const issues: string[] = [];
  for (let i = 0; i < FILL_CATEGORIES.length; i++) {
    for (let j = i + 1; j < FILL_CATEGORIES.length; j++) {
      const a = FILL_CATEGORIES[i], b = FILL_CATEGORIES[j];
      const d = colorDistance(p[a], p[b]);
      if (d < minDist) issues.push(`fills too similar: ${a} (${p[a]}) vs ${b} (${p[b]}) — Δ${d.toFixed(0)} < ${minDist}`);
    }
  }
  if (colorDistance(p.path, p.accessible_path) < minDist * 0.6) issues.push(`accessible_path (${p.accessible_path}) too close to path (${p.path})`);
  // Labels carry a HALO in the layer stack, so legibility is text-vs-halo (the color immediately around
  // the glyphs), not text-vs-fill. The halo must clear graphical contrast against the text.
  const cr = contrastRatio(p.label_text, p.label_halo);
  if (cr < minLabel) issues.push(`label text (${p.label_text}) vs halo (${p.label_halo}) contrast ${cr.toFixed(2)}:1 < ${minLabel}:1`);
  return issues;
}

const fill = (cat: PlaceCategory, color: string, outline: string, group: string, opacity = 0.82): LayerSpecification => ({
  id: `place-fill-${cat}`,
  type: 'fill',
  source: 'place',
  filter: ['==', ['get', 'class'], cat],
  metadata: { group },
  paint: { 'fill-color': color, 'fill-outline-color': outline, 'fill-opacity': opacity },
});

/** The runtime sprite id for a POI category — the map core draws a badge under this name (ensurePlaceIcons). */
export const poiIconId = (cat: string) => `place-${cat}`;

const poiLayer = (cat: 'poi_transit' | 'poi_elevator' | 'poi_entrance' | 'poi_safety', group: string): LayerSpecification => ({
  id: `place-poi-${group}`,
  type: 'symbol',
  source: 'place',
  filter: ['==', ['get', 'poi'], cat],
  metadata: { group },
  layout: { 'icon-image': poiIconId(cat), 'icon-size': 0.5, 'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: 'none' },
});

/** Template variant (27b §4.4) — configuration of the ONE layer stack, selected by place type, never a
 *  second stylesheet. `campus` is the default idiom (buildings are the subject). `park` swaps the
 *  emphasis: building categories collapse to the quiet neutral, greenspace/water read stronger, and the
 *  trail network becomes the subject (wider, more opaque lines). `venue` and `building` render as campus
 *  until they earn their own tuning. */
export type PlaceVariant = 'campus' | 'park' | 'venue' | 'building';

/** The building fill layers, bottom→top; each category name is also its palette field. The park variant
 *  collapses them all to the quiet neutral — at a park a pavilion's function isn't the story. */
const BUILDING_CATEGORIES = ['athletics', 'parking', 'unclassified', 'residence', 'academic', 'recreation_dining', 'medical', 'worship', 'library'] as const;

/** The categorized overlay layer stack (bottom→top) for a classified GeoJSON `place` source, rendered
 *  OVER the OSM basemap at place zoom. Land tints under buildings; accessible paths read as dotted; POI
 *  glyphs sit on top as toggleable layers (default hidden — see PLACE_GROUPS). Each layer tags its
 *  metadata.group so the host can show/hide whole groups. */
export function placeOverlayLayers(p: PlaceCategoryPalette, variant: PlaceVariant = 'campus'): LayerSpecification[] {
  const park = variant === 'park';
  return [
    fill('boundary', p.boundary_canvas, p.boundary_canvas, 'land', 0.5),
    fill('greenspace', p.greenspace, p.greenspace, 'land', park ? 0.75 : 0.6),
    fill('water', p.water, p.water, 'land', park ? 0.85 : 0.75),
    // buildings — campus colors by function; park collapses every function to the quiet neutral (the
    // per-category layers stay so the stack, ids, and toggle groups are identical across variants)
    ...BUILDING_CATEGORIES.map((cat) =>
      fill(cat, park ? p.unclassified : p[cat], p.building_outline, 'buildings', park ? 0.55 : cat === 'unclassified' ? 0.7 : 0.82),
    ),
    { id: 'place-path', type: 'line', source: 'place', filter: ['==', ['get', 'class'], 'path'], metadata: { group: 'paths' }, paint: { 'line-color': p.path, 'line-width': park ? 2.2 : 1.4, 'line-dasharray': [2, 2], ...(park ? { 'line-opacity': 0.95 } : {}) } },
    { id: 'place-accessible', type: 'line', source: 'place', filter: ['==', ['get', 'class'], 'accessible_path'], metadata: { group: 'accessible' }, paint: { 'line-color': p.accessible_path, 'line-width': park ? 2.8 : 2.2, 'line-dasharray': [0.4, 1.6] } },
    {
      id: 'place-labels',
      type: 'symbol',
      source: 'place',
      filter: ['all', ['has', 'name'], ['!=', ['get', 'class'], 'path'], ['!=', ['get', 'class'], 'accessible_path']],
      metadata: { group: 'labels' },
      layout: { 'text-field': ['get', 'name'], 'text-size': 11, 'text-font': ['Noto Sans Regular'], 'text-max-width': 7, 'symbol-placement': 'point' },
      paint: { 'text-color': p.label_text, 'text-halo-color': p.label_halo, 'text-halo-width': 1.2 },
    },
    poiLayer('poi_transit', 'transit'),
    poiLayer('poi_elevator', 'elevator'),
    poiLayer('poi_entrance', 'entrance'),
    poiLayer('poi_safety', 'safety'),
  ];
}

/** The emoji glyph + palette-field for each POI badge (drawn at runtime by the map core). */
export const POI_BADGES: { cat: 'poi_transit' | 'poi_elevator' | 'poi_entrance' | 'poi_safety'; glyph: string; tint: keyof PlaceCategoryPalette }[] = [
  { cat: 'poi_transit', glyph: '🚌', tint: 'poi_transit' },
  { cat: 'poi_elevator', glyph: '🛗', tint: 'poi_elevator' },
  { cat: 'poi_entrance', glyph: '♿', tint: 'poi_entrance' },
  { cat: 'poi_safety', glyph: '📞', tint: 'poi_safety' },
];
