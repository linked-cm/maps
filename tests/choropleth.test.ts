import { describe, expect, it } from 'vitest';
import { choroplethOpacityExpression, choroplethValueExpression } from '../src/choropleth';

describe('choropleth expressions', () => {
  it('joins feature codes to clamped coverage values', () => {
    expect(choroplethValueExpression([
      { id: 'PT', value: 72 },
      { id: 'ES', value: 130 },
      { id: 'FR', value: -4 },
    ])).toEqual([
      'match', ['get', 'code'],
      'PT', 72,
      'ES', 100,
      'FR', 0,
      0,
    ]);
  });

  it('keeps zero coverage transparent and increases opacity with coverage', () => {
    expect(choroplethOpacityExpression(
      [{ id: 'PT', value: 72 }],
      { minOpacity: 0.2, maxOpacity: 0.8 },
    )).toEqual([
      'interpolate', ['linear'],
      ['match', ['get', 'code'], 'PT', 72, 0],
      0, 0,
      5, 0.2,
      100, 0.8,
    ]);
  });
});
