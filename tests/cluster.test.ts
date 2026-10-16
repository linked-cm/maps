import { describe, it, expect } from 'vitest';
import { clusterByPixels } from '../src/cluster.js';

describe('clusterByPixels', () => {
  it('groups points within the radius and keeps far ones separate', () => {
    const pts = [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 10, y: 0 }, // near a
      { id: 'c', x: 500, y: 500 }, // far
    ];
    const clusters = clusterByPixels(pts, 40);
    expect(clusters).toHaveLength(2);
    const ab = clusters.find((c) => c.ids.includes('a'))!;
    expect(ab.ids.sort()).toEqual(['a', 'b']);
    expect(ab.x).toBe(5); // centroid
    expect(clusters.find((c) => c.ids.includes('c'))!.ids).toEqual(['c']);
  });

  it('a tighter radius splits a pair into singletons (the zoom-in effect)', () => {
    const pts = [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 30, y: 0 },
    ];
    expect(clusterByPixels(pts, 40)).toHaveLength(1); // zoomed out → clustered
    expect(clusterByPixels(pts, 20)).toHaveLength(2); // zoomed in → split
  });

  it('empty input → no clusters', () => {
    expect(clusterByPixels([], 40)).toEqual([]);
  });
});
