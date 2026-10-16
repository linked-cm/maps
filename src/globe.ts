import maplibregl, { type Map as MLMap, type Marker, type StyleSpecification } from 'maplibre-gl';
import type { LngLat } from './index.js';

// Impact globe (portable core, sibling of createLinkedMap) — MapLibre's globe projection rendering the
// actual earth, with glowing dots where teams are serving and pulse "pings" for fresh impact. Slow
// auto-rotation that pauses while the user drags and resumes after idle. Framework-agnostic and
// client-only: MapLibre needs window/WebGL.

export interface GlobeDot {
  id: string;
  at: LngLat;
  color: string;
  /** px diameter (default 10) — scale by significance (e.g. hours). */
  size?: number;
  label?: string;
}

export interface ImpactGlobeHandle {
  setDots(dots: GlobeDot[]): void;
  /** A one-shot expanding pulse at a location (fresh impact). */
  ping(at: LngLat, color: string): void;
  onDotClick(cb: (id: string) => void): () => void;
  resize(): void;
  destroy(): void;
}

export interface ImpactGlobeOptions {
  style: string | StyleSpecification;
  center?: LngLat;
  zoom?: number;
  /** seconds per full rotation (default 90 — stately, not dizzy). */
  spinSecondsPerRev?: number;
}

function dotElement(d: GlobeDot): HTMLDivElement {
  const el = document.createElement('div');
  const size = d.size ?? 10;
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${d.color};` +
    `box-shadow:0 0 ${size}px ${d.color}, 0 0 ${size * 2.2}px ${d.color}66;cursor:pointer;box-sizing:border-box;`;
  if (d.label) el.title = d.label;
  return el;
}

export function createImpactGlobe(container: HTMLElement, opts: ImpactGlobeOptions): ImpactGlobeHandle {
  const center = opts.center ?? { lng: -98, lat: 30 };
  const map: MLMap = new maplibregl.Map({
    container,
    style: opts.style as StyleSpecification | string,
    center: [center.lng, center.lat],
    zoom: opts.zoom ?? 1.6,
    interactive: true,
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: false,
  });
  map.touchZoomRotate.disableRotation();
  map.scrollZoom.disable(); // the page scrolls past the globe; pinch/double-tap still zoom
  map.on('style.load', () => map.setProjection({ type: 'globe' }));

  // ── slow spin, paused on interaction, resumes after idle ──
  const msPerRev = (opts.spinSecondsPerRev ?? 90) * 1000;
  let raf = 0;
  let last = 0;
  let pausedUntil = 0;
  let alive = true;
  const spin = (t: number) => {
    if (!alive) return;
    if (last && t > pausedUntil) {
      const c = map.getCenter();
      map.setCenter([c.lng + ((t - last) / msPerRev) * 360, c.lat]);
    }
    last = t;
    raf = requestAnimationFrame(spin);
  };
  raf = requestAnimationFrame(spin);
  const pause = () => {
    pausedUntil = performance.now() + 4000;
  };
  map.on('mousedown', pause);
  map.on('touchstart', pause);
  map.on('drag', pause);
  map.on('zoom', pause);

  let markers: Marker[] = [];
  let clickCb: ((id: string) => void) | undefined;

  return {
    setDots(dots) {
      for (const mk of markers) mk.remove();
      markers = dots.map((d) => {
        const el = dotElement(d);
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          clickCb?.(d.id);
        });
        return new maplibregl.Marker({ element: el }).setLngLat([d.at.lng, d.at.lat]).addTo(map);
      });
    },
    ping(at, color) {
      const el = document.createElement('div');
      el.style.cssText = `width:14px;height:14px;border-radius:50%;border:2px solid ${color};box-sizing:border-box;pointer-events:none;`;
      const mk = new maplibregl.Marker({ element: el }).setLngLat([at.lng, at.lat]).addTo(map);
      const anim = el.animate(
        [
          { transform: 'scale(1)', opacity: 0.9 },
          { transform: 'scale(4)', opacity: 0 },
        ],
        { duration: 1600, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
      );
      anim.onfinish = () => mk.remove();
    },
    onDotClick(cb) {
      clickCb = cb;
      return () => {
        if (clickCb === cb) clickCb = undefined;
      };
    },
    resize: () => map.resize(),
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      for (const mk of markers) mk.remove();
      map.remove();
    },
  };
}
