/** A single value joined to a GeoJSON feature by its string identifier. */
export interface ChoroplethDatum {
  id: string;
  value: number;
  label?: string;
  detail?: string;
}

export interface ChoroplethOptions {
  /** GeoJSON feature property containing the identifier used by `data.id`. */
  idProperty?: string;
  /** A resolved CSS color. MapLibre cannot resolve CSS custom-property syntax. */
  color: string;
  minOpacity?: number;
  maxOpacity?: number;
  outlineOpacity?: number;
}

export interface ChoroplethHover {
  datum: ChoroplethDatum;
  point: { x: number; y: number };
}

export interface CountryFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: { code: string; name: string };
    geometry: unknown;
  }>;
}

/**
 * Build a MapLibre expression that joins a feature identifier to its numeric
 * value. Kept pure so applications can test the data-to-style contract without
 * constructing a WebGL map.
 */
export function choroplethValueExpression(
  values: readonly ChoroplethDatum[],
  idProperty = 'code',
): unknown[] {
  const pairs = values.flatMap(({ id, value }) => [id, Math.max(0, Math.min(100, value))]);
  return ['match', ['get', idProperty], ...pairs, 0];
}

export function choroplethOpacityExpression(
  values: readonly ChoroplethDatum[],
  options: Pick<ChoroplethOptions, 'idProperty' | 'minOpacity' | 'maxOpacity'> = {},
): unknown[] {
  const minOpacity = options.minOpacity ?? 0.16;
  const maxOpacity = options.maxOpacity ?? 0.78;
  return [
    'interpolate',
    ['linear'],
    choroplethValueExpression(values, options.idProperty),
    0,
    0,
    5,
    minOpacity,
    100,
    maxOpacity,
  ];
}
