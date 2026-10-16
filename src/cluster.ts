// Pixel-space point clustering (WP36 — the Game Board manual-selection layer). With many stories, nearby
// dots overlap and can't be tapped individually; this greedily groups points within a pixel radius into
// clusters that SPLIT APART as you zoom in (because projected pixel distances grow with zoom). Pure +
// unit-testable; the map stage feeds it projected screen coordinates and re-runs it on zoom.

export interface ClusterInput {
  id: string;
  x: number; // screen px
  y: number;
}
export interface Cluster {
  ids: string[];
  x: number; // centroid px
  y: number;
}
export function clusterByPixels(pts: ClusterInput[], radius: number): Cluster[] {
  const used = new Array(pts.length).fill(false);
  const r2 = radius * radius;
  const out: Cluster[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const ids = [pts[i].id];
    let sx = pts[i].x;
    let sy = pts[i].y;
    for (let j = i + 1; j < pts.length; j++) {
      if (used[j]) continue;
      const dx = pts[i].x - pts[j].x;
      const dy = pts[i].y - pts[j].y;
      if (dx * dx + dy * dy <= r2) {
        used[j] = true;
        ids.push(pts[j].id);
        sx += pts[j].x;
        sy += pts[j].y;
      }
    }
    out.push({ ids, x: sx / ids.length, y: sy / ids.length });
  }
  return out;
}
