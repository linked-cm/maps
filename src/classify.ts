// Place cartography — OSM tag → SERVE category classifier (plan 034 §P1). Pure + framework-agnostic
// (no host-app types), so it runs in offline build scripts and browser clients.
// The category set is the CONTRACT every PlaceCategoryPalette must satisfy (theme/placeMapStyle). High-
// confidence tags classify deterministically; an unknown building drops to 'unclassified' (a neutral
// fill) and is a curation/enrichment target — never silently mis-colored.

export type PlaceCategory =
  | 'residence'
  | 'academic'
  | 'library'
  | 'recreation_dining'
  | 'athletics'
  | 'parking'
  | 'worship'
  | 'medical'
  | 'greenspace'
  | 'water'
  | 'path'
  | 'accessible_path'
  | 'boundary'
  | 'unclassified';

export type PoiCategory = 'poi_transit' | 'poi_elevator' | 'poi_entrance' | 'poi_safety';

/** The POI glyph categories — rendered as toggleable sprite layers over the campus (plan 034). */
export const POI_CATEGORIES: PoiCategory[] = ['poi_transit', 'poi_elevator', 'poi_entrance', 'poi_safety'];

/** The building/area/line categories a PlaceCategoryPalette must color (POIs are sprite-glyphs, separate). */
export const PLACE_CATEGORIES: PlaceCategory[] = [
  'boundary',
  'greenspace',
  'water',
  'residence',
  'academic',
  'library',
  'recreation_dining',
  'athletics',
  'parking',
  'worship',
  'medical',
  'path',
  'accessible_path',
  'unclassified',
];

type Tags = Record<string, string | undefined>;
const has = (t: Tags, k: string, ...v: string[]) => t[k] != null && (v.length === 0 || v.includes(t[k] as string));

export interface Classification {
  category: PlaceCategory;
  confidence: number; // 0..1 — high for explicit function tags, low for building=yes fallbacks
}

/** Classify a building/area/line feature's OSM tags into a SERVE place category (plan 034 §7.5). */
export function classifyFeature(t: Tags): Classification {
  // ── lines: paths first (accessible path is a path + wheelchair) ──
  if (has(t, 'highway', 'footway', 'path', 'pedestrian', 'steps', 'cycleway')) {
    if (has(t, 'wheelchair', 'yes', 'designated')) return { category: 'accessible_path', confidence: 0.95 };
    return { category: 'path', confidence: 0.9 };
  }
  // ── water ──
  if (has(t, 'natural', 'water') || t.waterway != null) return { category: 'water', confidence: 0.95 };
  // ── greenspace ──
  if (has(t, 'leisure', 'park', 'garden', 'pitch', 'playground') || has(t, 'landuse', 'grass', 'recreation_ground', 'meadow') || has(t, 'natural', 'wood', 'scrub', 'grassland')) return { category: 'greenspace', confidence: 0.85 };
  // ── amenity-driven function (wins over building=yes) ──
  if (has(t, 'amenity', 'library')) return { category: 'library', confidence: 0.98 };
  if (has(t, 'amenity', 'place_of_worship')) return { category: 'worship', confidence: 0.95 };
  if (has(t, 'amenity', 'hospital', 'clinic', 'doctors', 'pharmacy') || t.healthcare != null) return { category: 'medical', confidence: 0.9 };
  if (has(t, 'amenity', 'restaurant', 'cafe', 'food_court', 'fast_food', 'bar', 'pub') || has(t, 'leisure', 'sports_centre', 'fitness_centre')) return { category: 'recreation_dining', confidence: 0.85 };
  if (has(t, 'amenity', 'parking') || has(t, 'building', 'parking')) return { category: 'parking', confidence: 0.9 };
  // ── athletics ──
  if (has(t, 'leisure', 'stadium', 'track', 'sports_hall') || has(t, 'building', 'stadium', 'sports_hall')) return { category: 'athletics', confidence: 0.85 };
  // ── building function ──
  if (has(t, 'building', 'dormitory', 'residential', 'apartments', 'house', 'terrace')) return { category: 'residence', confidence: 0.85 };
  if (has(t, 'building', 'university', 'college', 'school', 'civic', 'public', 'office') || t.office != null || has(t, 'amenity', 'university', 'college', 'school')) return { category: 'academic', confidence: 0.8 };
  // ── any remaining building: known footprint, unknown function → neutral fill + enrichment queue ──
  if (t.building != null) return { category: 'unclassified', confidence: 0.2 };
  return { category: 'unclassified', confidence: 0 };
}

/** Classify a POINT feature into a functional glyph category, or null if it isn't a place-map POI. */
export function classifyPoi(t: Tags): PoiCategory | null {
  if (has(t, 'emergency', 'phone')) return 'poi_safety';
  if (has(t, 'highway', 'elevator') || has(t, 'elevator', 'yes')) return 'poi_elevator';
  if (t.entrance != null && has(t, 'wheelchair', 'yes', 'designated')) return 'poi_entrance';
  if (has(t, 'highway', 'bus_stop') || has(t, 'public_transport', 'platform', 'stop_position')) return 'poi_transit';
  return null;
}
