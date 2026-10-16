import { describe, it, expect } from 'vitest';
import { placeOverlayLayers, type PlaceCategoryPalette } from '../src/placePalette.js';

// 27b §4.4 — template VARIANTS are configuration of the one layer stack, never a second stylesheet.
// These tests pin the contract: identical structure (ids + toggle groups) across variants, with the park
// variant collapsing building emphasis and promoting the trail network.

const pal: PlaceCategoryPalette = {
  boundary_canvas: '#112211',
  greenspace: '#22aa55',
  water: '#3388cc',
  residence: '#cc8844',
  academic: '#8855cc',
  library: '#cc5588',
  recreation_dining: '#dd9933',
  athletics: '#44bbaa',
  parking: '#888899',
  worship: '#aa77dd',
  medical: '#dd5555',
  unclassified: '#778077',
  building_outline: '#223322',
  path: '#ddddcc',
  accessible_path: '#cc88ff',
  label_text: '#f2f2ea',
  label_halo: '#1a221a',
  poi_transit: '#66aaff',
  poi_elevator: '#ffaa66',
  poi_entrance: '#66ddaa',
  poi_safety: '#ff6666',
};

const byId = (layers: ReturnType<typeof placeOverlayLayers>) => new Map(layers.map((l) => [l.id, l]));

describe('place overlay template variants', () => {
  const campus = placeOverlayLayers(pal);
  const park = placeOverlayLayers(pal, 'park');

  it('variants share the exact same layer ids and toggle groups (toggles are variant-agnostic)', () => {
    expect(park.map((l) => l.id)).toEqual(campus.map((l) => l.id));
    expect(park.map((l) => (l.metadata as { group: string }).group)).toEqual(campus.map((l) => (l.metadata as { group: string }).group));
  });

  it('campus colors buildings by function; park collapses them to the quiet neutral', () => {
    const c = byId(campus), p = byId(park);
    expect((c.get('place-fill-academic') as { paint: Record<string, unknown> }).paint['fill-color']).toBe(pal.academic);
    for (const cat of ['academic', 'residence', 'library', 'athletics', 'worship'] as const) {
      expect((p.get(`place-fill-${cat}`) as { paint: Record<string, unknown> }).paint['fill-color'], cat).toBe(pal.unclassified);
    }
  });

  it('park promotes the trail network (wider paths) and the land story (stronger greenspace)', () => {
    const c = byId(campus), p = byId(park);
    const width = (m: Map<string, unknown>, id: string) => (m.get(id) as { paint: Record<string, number> }).paint['line-width'];
    expect(width(p, 'place-path')).toBeGreaterThan(width(c, 'place-path'));
    expect(width(p, 'place-accessible')).toBeGreaterThan(width(c, 'place-accessible'));
    const green = (m: Map<string, unknown>) => (m.get('place-fill-greenspace') as { paint: Record<string, number> }).paint['fill-opacity'];
    expect(green(p)).toBeGreaterThan(green(c));
  });

  it('venue falls back to the campus idiom (no separate stylesheet until it earns one)', () => {
    expect(placeOverlayLayers(pal, 'venue')).toEqual(campus);
  });
});
