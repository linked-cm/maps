import type { StyleSpecification, LayerSpecification } from 'maplibre-gl';

// Token-driven basemap recolor (the portable maps core, framework-agnostic). Given a MapLibre style
// (OpenMapTiles schema — positron/planetiler) and a flat MapPalette of category colors, it rewrites every
// layer's paint so the map matches a host design system. No host-app types here — the app maps its theme
// tokens → MapPalette (see src/theme/mapStyle.ts). All 8 Dusk themes (and future ones) reuse this for free.

export interface MapPalette {
  land: string; // earth / background fill
  water: string; // oceans, rivers, lakes
  green: string; // parks, woods, landcover
  building: string; // building fill
  road: string; // road fill
  roadCasing: string; // road outline / casing
  boundary: string; // admin borders
  text: string; // label text
  textHalo: string; // label halo (usually the land color)
  dark: boolean; // appearance hint (affects nothing structural; kept for callers)
}

// ---- tiny color math (hex / rgb[a] in, hex out) ---------------------------------------------------
type RGB = { r: number; g: number; b: number };

function parse(c: string): RGB {
  c = c.trim();
  if (c[0] === '#') {
    const h = c.slice(1);
    const f = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
    return { r: parseInt(f.slice(0, 2), 16), g: parseInt(f.slice(2, 4), 16), b: parseInt(f.slice(4, 6), 16) };
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b] = m[1].split(',').map((x) => parseFloat(x));
    return { r, g, b };
  }
  return { r: 128, g: 128, b: 128 };
}
const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const hex = ({ r, g, b }: RGB) => '#' + [r, g, b].map((n) => clamp(n).toString(16).padStart(2, '0')).join('');

/** Linear blend a→b by t∈[0,1]. */
export function mix(a: string, b: string, t: number): string {
  const x = parse(a), y = parse(b);
  return hex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}
/** Lighten toward white (amt∈[0,1]). */
export const lighten = (c: string, amt: number) => mix(c, '#ffffff', amt);
/** Darken toward black (amt∈[0,1]). */
export const darken = (c: string, amt: number) => mix(c, '#000000', amt);
/** Perceived luminance 0..1. */
export function luminance(c: string): number {
  const { r, g, b } = parse(c);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
export const isDark = (c: string) => luminance(c) < 0.5;

// ---- the recolor ----------------------------------------------------------------------------------
const has = (id: string, ...parts: string[]) => parts.some((p) => id.includes(p));

/** Return a deep-cloned style whose layer paints are rewritten from `p`. Idempotent; pure. */
export function recolorStyle(style: StyleSpecification, p: MapPalette): StyleSpecification {
  const out: StyleSpecification = JSON.parse(JSON.stringify(style));
  out.layers = (out.layers as LayerSpecification[]).map((layer) => {
    const id = layer.id.toLowerCase();
    const paint: Record<string, unknown> = { ...(layer.paint as Record<string, unknown>) };
    switch (layer.type) {
      case 'background':
        paint['background-color'] = p.land;
        break;
      case 'fill':
        if (has(id, 'water', 'ocean', 'sea', 'bay')) paint['fill-color'] = p.water;
        else if (has(id, 'wood', 'forest', 'grass', 'park', 'cemetery', 'golf', 'pitch', 'garden', 'landcover', 'wetland', 'vegetation')) paint['fill-color'] = p.green;
        else if (has(id, 'building')) paint['fill-color'] = p.building;
        else if (has(id, 'landuse', 'residential', 'industrial', 'sand', 'pedestrian', 'aeroway', 'runway')) paint['fill-color'] = mix(p.land, p.building, 0.4);
        else paint['fill-color'] = p.land;
        break;
      case 'line':
        if (has(id, 'water', 'waterway', 'river', 'canal', 'stream')) paint['line-color'] = p.water;
        else if (has(id, 'boundary', 'admin', 'border')) paint['line-color'] = p.boundary;
        else if (has(id, 'building')) paint['line-color'] = mix(p.building, p.road, 0.5);
        else if (has(id, 'casing', 'outline')) paint['line-color'] = p.roadCasing;
        else if (has(id, 'road', 'highway', 'street', 'bridge', 'tunnel', 'transport', 'rail', 'path', 'track', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'service', 'link')) paint['line-color'] = p.road;
        break;
      case 'symbol':
        paint['text-color'] = has(id, 'water', 'marine', 'ocean') ? mix(p.water, p.text, 0.6) : p.text;
        paint['text-halo-color'] = p.textHalo;
        if (paint['text-halo-width'] == null) paint['text-halo-width'] = 1.1;
        break;
      default:
        break;
    }
    return { ...layer, paint } as LayerSpecification;
  });
  return out;
}
