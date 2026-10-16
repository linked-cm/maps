import maplibregl, { type Map as MLMap, type Marker, type StyleSpecification } from 'maplibre-gl';
import type { LngLat } from './index.js';
import { clusterByPixels } from './cluster.js';

// Cinematic map stage (portable core, sibling of createLinkedMap / createImpactGlobe — WP36 / plan
// 029). ONE MapLibre map that is both the orbiting globe (macro beat, glowing dots, pings, slow spin that
// yields to touch) AND the camera that DIVES to ground (pitched, banked) for a story and LIFTS back out.
// Framework-agnostic, client-only (maplibre needs window/WebGL). The React organism drives it with the pure
// camera poses (lib/gameBoard/camera) and listens for the user-gesture seam.

export interface StageDot {
  id: string;
  at: LngLat;
  color: string;
  size?: number; // px (default 12)
  label?: string; // shown on the dot (tap-to-dive affordance)
}

export interface CameraMove {
  center?: LngLat;
  zoom: number;
  pitch: number;
  bearing: number;
  duration: number;
  curve?: number;
}

export interface GameBoardStageHandle {
  setDots(dots: StageDot[]): void;
  /** Animate the camera (our move — does NOT trip onGesture). Resolves when the move settles. */
  moveTo(move: CameraMove): Promise<void>;
  /** Warm the tile cache for a destination BEFORE animating to it (jump there hidden, wait for tiles to
   *  settle, jump back) — so the dive flies over already-loaded tiles instead of loading mid-flight.
   *  Call it under a cover; resolves when tiles are idle (or a cap elapses). */
  prefetch(move: CameraMove): Promise<void>;
  /** Hard-stop any in-flight camera animation (the seam's freeze). */
  stop(): void;
  /** Enable/disable the slow globe spin (paused automatically on user interaction; this is the master switch). */
  setSpin(on: boolean): void;
  /** Fires when a glowing dot is tapped (tap-to-dive). Does not trip onGesture. */
  onDot(cb: (id: string) => void): () => void;
  /** A one-shot expanding pulse (fresh impact / arrival accent). */
  ping(at: LngLat, color: string): void;
  /** Fires on a real user gesture (pointerdown/wheel) — the cinema↔explore seam. Not our own moves. */
  onGesture(cb: () => void): () => void;
  setStyle(style: string | StyleSpecification): void;
  resize(): void;
  destroy(): void;
}

function dotElement(d: StageDot, onTap: (id: string) => void): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;';
  const size = d.size ?? 12;
  const dot = document.createElement('div');
  dot.style.cssText =
    `width:${size}px;height:${size}px;border-radius:50%;background:${d.color};` +
    `box-shadow:0 0 ${size}px ${d.color}, 0 0 ${size * 2.4}px ${d.color}66;box-sizing:border-box;`;
  wrap.appendChild(dot);
  if (d.label) {
    const lab = document.createElement('div');
    lab.textContent = d.label;
    lab.style.cssText =
      'max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:var(--typography-font-family);' +
      'font-size:11px;font-weight:600;color:#fff;background:rgba(0,0,0,0.5);padding:2px 8px;border-radius:999px;' +
      'backdrop-filter:blur(6px);text-shadow:0 1px 4px rgba(0,0,0,0.6);';
    wrap.appendChild(lab);
  }
  // tap-to-dive: handle the click, and stop the pointerdown from reaching the map's gesture seam
  wrap.addEventListener('pointerdown', (e) => e.stopPropagation());
  wrap.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap(d.id);
  });
  return wrap;
}

// Great-circle angular distance (degrees) between two lng/lat — used to tell whether a point is on the globe's
// near or FAR hemisphere relative to the camera's sub-point (so far-side markers can be hidden, not bled through).
const toRad = (d: number) => (d * Math.PI) / 180;
function angularDeg(aLng: number, aLat: number, bLng: number, bLat: number): number {
  const la1 = toRad(aLat);
  const la2 = toRad(bLat);
  const dLng = toRad(bLng - aLng);
  const c = Math.sin(la1) * Math.sin(la2) + Math.cos(la1) * Math.cos(la2) * Math.cos(dLng);
  return (Math.acos(Math.min(1, Math.max(-1, c))) * 180) / Math.PI;
}
const VISIBLE_LIMB = 88; // beyond this many degrees from the camera sub-point, a point is on the far side

function clusterElement(count: number, color: string, onTap: () => void): HTMLDivElement {
  const el = document.createElement('div');
  const size = 36;
  el.style.cssText =
    `width:${size}px;height:${size}px;border-radius:50%;display:flex;align-items:center;justify-content:center;` +
    `background:${color};color:#06070d;font-family:var(--typography-font-family);font-weight:800;font-size:14px;` +
    `border:2px solid rgba(255,255,255,0.9);box-shadow:0 0 ${size}px ${color}, 0 0 ${size * 1.9}px ${color}66;cursor:pointer;box-sizing:border-box;`;
  el.textContent = String(count);
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap();
  });
  return el;
}

export function createGameBoardStage(container: HTMLElement, opts: { style: string | StyleSpecification; center?: LngLat }): GameBoardStageHandle {
  const center = opts.center ?? { lng: -40, lat: 25 };
  const map: MLMap = new maplibregl.Map({
    container,
    style: opts.style as StyleSpecification | string,
    center: [center.lng, center.lat],
    zoom: 1.7,
    interactive: true,
    dragRotate: true,
    attributionControl: false,
    maxTileCacheSize: 900, // hold dive destinations warm so a revisit/zoom doesn't re-fetch
    fadeDuration: 80, // crisper tile cross-fade (less "popping" as tiles arrive)
  });
  map.on('style.load', () => map.setProjection({ type: 'globe' }));
  (container as unknown as { __map: MLMap }).__map = map; // headless-test escape hatch

  // ── slow spin, paused on interaction, resumes after idle (generalized from createImpactGlobe) ──
  const MS_PER_REV = 140 * 1000;
  let raf = 0;
  let last = 0;
  let pausedUntil = 0;
  let spinning = false;
  let alive = true;
  const spin = (t: number) => {
    if (!alive) return;
    if (spinning && last && t > pausedUntil) {
      const c = map.getCenter();
      map.setCenter([c.lng + ((t - last) / MS_PER_REV) * 360, c.lat]);
    }
    last = t;
    raf = requestAnimationFrame(spin);
  };
  raf = requestAnimationFrame(spin);

  let gestureCb: (() => void) | undefined;
  const onGestureRaw = () => {
    pausedUntil = performance.now() + 6000;
    gestureCb?.();
  };
  // capture real gestures only (our flyTo/easeTo don't emit these DOM events)
  container.addEventListener('pointerdown', onGestureRaw, { passive: true });
  container.addEventListener('wheel', onGestureRaw, { passive: true });

  let markers: { marker: Marker; lng: number; lat: number }[] = [];
  let dotData: StageDot[] = [];
  let dotCb: ((id: string) => void) | undefined;
  let settle: (() => void) | null = null;
  let animating = false; // true during our flyTo (moveTo) — suppress reclustering until it settles
  let renderScheduled = 0;

  // (Re)render the dots as clusters for the CURRENT viewport. Nearby dots merge into a counted cluster that
  // splits as you zoom in (pixel distances grow with zoom). Singletons keep the glowing tap-to-dive dot.
  // hide markers on the globe's FAR side (so they don't bleed through). Cheap; runs on every camera move.
  const updateOcclusion = () => {
    const c = map.getCenter();
    for (const m of markers) {
      m.marker.getElement().style.visibility = angularDeg(c.lng, c.lat, m.lng, m.lat) <= VISIBLE_LIMB ? 'visible' : 'hidden';
    }
  };

  const renderDots = () => {
    if (!alive) return;
    if (!map.getContainer().clientWidth) return; // not laid out yet — load/resize will retry (project() is meaningless at 0×0)
    for (const m of markers) m.marker.remove();
    markers = [];
    if (!dotData.length) return;
    const byId = new Map(dotData.map((d) => [d.id, d]));
    const pts = dotData.map((d) => {
      const p = map.project([d.at.lng, d.at.lat]);
      return { id: d.id, x: p.x, y: p.y };
    });
    for (const g of clusterByPixels(pts, 46)) {
      if (g.ids.length === 1) {
        const d = byId.get(g.ids[0])!;
        markers.push({ marker: new maplibregl.Marker({ element: dotElement(d, (id) => dotCb?.(id)) }).setLngLat([d.at.lng, d.at.lat]).addTo(map), lng: d.at.lng, lat: d.at.lat });
      } else {
        const members = g.ids.map((id) => byId.get(id)!).filter(Boolean);
        const lng = members.reduce((a, m) => a + m.at.lng, 0) / members.length;
        const lat = members.reduce((a, m) => a + m.at.lat, 0) / members.length;
        markers.push({ marker: new maplibregl.Marker({ element: clusterElement(members.length, members[0].color, () => map.easeTo({ center: [lng, lat], zoom: Math.min(map.getZoom() + 2.6, 7.5), duration: 800 })) }).setLngLat([lng, lat]).addTo(map), lng, lat });
      }
    }
    updateOcclusion();
  };
  const scheduleRender = () => {
    if (renderScheduled) return;
    renderScheduled = requestAnimationFrame(() => {
      renderScheduled = 0;
      if (!animating) renderDots();
    });
  };

  map.on('moveend', () => {
    if (settle) {
      const s = settle;
      settle = null;
      s();
    } else if (!animating) {
      renderDots(); // re-cluster after a user pan/zoom settles
    }
  });
  map.on('zoom', scheduleRender); // split/merge live while zooming (pinch, or a cluster-tap zoom-in)
  map.on('move', updateOcclusion); // hide far-side markers as the globe turns (spin / fly)
  map.on('load', () => {
    // make the space AROUND the globe transparent so a DOM backdrop (the global cause gradient) shows through
    try {
      if (map.getLayer('background')) map.setPaintProperty('background', 'background-color', 'rgba(0,0,0,0)');
    } catch {
      /* style without a background layer — nothing to clear */
    }
    renderDots(); // first honest render once the map is laid out (project() is meaningless before this)
  });

  return {
    setDots(dots) {
      dotData = dots;
      renderDots(); // render now if laid out; the load/resize hooks retry if the box isn't sized yet
    },
    onDot(cb) {
      dotCb = cb;
      return () => {
        if (dotCb === cb) dotCb = undefined;
      };
    },
    moveTo(move) {
      return new Promise<void>((resolve) => {
        animating = true;
        const done = () => {
          animating = false;
          renderDots();
          resolve();
        };
        settle = done;
        const opt: maplibregl.FlyToOptions = { zoom: move.zoom, pitch: move.pitch, bearing: move.bearing, duration: move.duration, curve: move.curve ?? 1.42, essential: true };
        if (move.center) opt.center = [move.center.lng, move.center.lat];
        map.flyTo(opt);
        // safety: if moveend doesn't fire (e.g. a no-op move), resolve after the duration
        setTimeout(() => {
          if (settle === done) {
            settle = null;
            done();
          }
        }, move.duration + 400);
      });
    },
    prefetch(move) {
      return new Promise<void>((resolve) => {
        const c = map.getCenter();
        const here: maplibregl.JumpToOptions = { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
        const target: maplibregl.JumpToOptions = { zoom: move.zoom, pitch: move.pitch, bearing: move.bearing };
        if (move.center) target.center = [move.center.lng, move.center.lat];
        map.jumpTo(target); // request the destination tiles (held under a cover by the caller)
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          map.off('idle', finish);
          map.jumpTo(here); // restore so the visible dive runs from the start camera
          resolve();
        };
        map.on('idle', finish); // fires once the destination viewport's tiles have loaded
        setTimeout(finish, 1600); // hard cap so a slow tile never stalls the tour
      });
    },
    stop() {
      map.stop();
    },
    setSpin(on) {
      spinning = on;
    },
    ping(at, color) {
      const c = map.getCenter();
      if (angularDeg(c.lng, c.lat, at.lng, at.lat) > VISIBLE_LIMB) return; // far side — would bleed through the globe
      const el = document.createElement('div');
      el.style.cssText = `width:16px;height:16px;border-radius:50%;border:2px solid ${color};box-sizing:border-box;pointer-events:none;`;
      const mk = new maplibregl.Marker({ element: el }).setLngLat([at.lng, at.lat]).addTo(map);
      el.animate([{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(4.5)', opacity: 0 }], { duration: 1700, easing: 'cubic-bezier(0.2,0.7,0.2,1)' }).onfinish = () => mk.remove();
    },
    onGesture(cb) {
      gestureCb = cb;
      return () => {
        if (gestureCb === cb) gestureCb = undefined;
      };
    },
    setStyle: (style) => map.setStyle(style as StyleSpecification, { diff: true }),
    resize: () => {
      map.resize();
      renderDots(); // the box is now sized — (re)place the dots/clusters correctly
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      if (renderScheduled) cancelAnimationFrame(renderScheduled);
      container.removeEventListener('pointerdown', onGestureRaw);
      container.removeEventListener('wheel', onGestureRaw);
      for (const m of markers) m.marker.remove();
      map.remove();
    },
  };
}
