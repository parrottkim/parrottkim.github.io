import { breakup } from './breakup.js';
import { converge } from './converge.js';
import { droplets, easing, merge as mergeStrength, radius as radiusConfig, scale as scales, glass as optics } from '../config.js';
import { modes, type TransitionMode, type CollapseStyle } from '../modes.js';
export const smooth = (x: number) => {
  x = Math.max(0, Math.min(1, x));
  return easing.ramp(x);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (p: number, start: number, end: number) =>
  smooth((p - start) / (end - start));

const ease = easing.travel;

export interface SceneOptions {
  collapseStyle?: CollapseStyle;
  reverse?: boolean;
  seed?: number;
}
export type Scene = ReturnType<typeof scene>;

export function scene(
  w: number,
  h: number,
  mode: TransitionMode,
  p: number,
  { collapseStyle = 'circle', reverse = false, seed = 0 }: SceneOptions = {},
) {
  if (!Object.hasOwn(modes, mode)) mode = 'collapse';
  p = Math.max(0, Math.min(1, p));
  // Rewind the effect and swap its pages together. The player clock still runs forward.
  const rewind = reverse && mode !== 'lens';
  p = Math.max(0, Math.min(1, easing.timeline(rewind ? 1 - p : p)));
  const sheet = mode === 'stack' || mode === 'wipe';
  const reveal = (
    mode === 'surge' ||
    mode === 'converge' ||
    mode === 'lens' ||
    mode === 'rain' ||
    sheet
  ) !== rewind;
  const progress = p;
  const t = ease(progress);
  const motion: [number, number, number, number] = [0, progress, w / h, t];
  const m = Math.min(w, h);
  const offsets: number[] = [],
    circles: number[] = [],
    blobs: { x: number; y: number; r: number }[] = [];
  function add(x: number, y: number, r: number) {
    circles.push(x / h, (h - y) / h, r / h, 0);
    blobs.push({ x, y, r });
  }

  let frame,
    merge = 0.001,
    scale = 1,
    outgoing,
    incoming,
    glass;
  if (mode === 'collapse') {
    // Both styles close over a stationary page.
    // Slow draw-in followed by a short snap, with continuous velocity.
    const close = mix(p + p * p * (1 - p), ramp(p, 0.42, 1), easing.collapseSnap);
    const remaining = Math.max(0, 1 - close);
    let radius;
    if (collapseStyle === 'frame') {
      const side = remaining ** radiusConfig.frameExponent * (1 + 0.12 * (1 - ramp(p, 0, 0.3)));
      const corner = radiusConfig.frameCorner * m * close * remaining;
      frame = {
        width: w * side + 2 * corner,
        height: h * side + 2 * corner,
        corner,
      };
      radius = (m * side) / 2 + corner;
      motion[0] = 7;
      motion[1] = side;
      motion[3] = corner / h;
      merge = 0.000001;
      scale = mix(1, scales.frame, close);
    } else {
      const padding = Math.min(radiusConfig.paddingPx, m * radiusConfig.paddingRatio);
      radius = (Math.hypot(w, h) / 2 + padding) * remaining ** radiusConfig.circleExponent;
      // Close the iris over the original pixels so type stays registered.
      scale = mix(1, scales.circle, close);
    }
    if (radius > 0.5) {
      add(w / 2, h / 2, radius);
      // The fourth component scales only the outgoing ink, never the grid.
      circles[3] = scale;
      offsets.push(0, 0);
    }
    incoming = 1;
    outgoing = blobs.length ? 1 : 0;
    glass = outgoing;
  } else if (mode === 'converge') {
    merge = mergeStrength.converge * m / h;
    converge(w, h, p, seed, (x, y, r) => {
      add(x, y, r);
      offsets.push(0, 0);
    });
    incoming = 1;
    outgoing = 1;
    glass = blobs.length ? 1 : 0;
  } else if (mode === 'rain' || mode === 'dissolve') {
    const pitch = Math.max(droplets.minPitchPx, Math.sqrt((w * h) / Math.max(1, droplets[mode].count)));
    motion[0] = mode === 'rain' ? 4 : 5;
    motion[3] = pitch / h;
    merge = 0.000001;
    // The zero-radius anchor has no position. Share its x slot as a playback seed.
    add(w / 2, h / 2, 0);
    circles[0] = seed;
    offsets.push(0, 0);
    incoming = 1;
    outgoing = 1;
    glass = (mode === 'dissolve' ? p === 1 : p === 0) ? 0 : 1;
  } else if (mode === 'lens') {
    // The whole viewport sits inside the lens. Keep the rim offscreen.
    motion[0] = 6;
    // Fade the initial velocity boost to zero with a matching slope at halfway.
    const lead = easing.lensReverseStart * p * Math.max(0, 1 - 2 * p) ** 2;
    motion[1] = reverse ? -(t + lead) : t;
    // Scale only the distortion, keeping travel identical in both orientations.
    const { lens, mobileLensRatio } = optics.refraction;
    const strength = lens * mix(mobileLensRatio, 1, ramp(m, 480, 768));
    motion[3] = Math.min(0.5, Math.max(0, strength)) * smooth(1 - Math.abs(2 * p - 1));
    add(w / 2, h / 2, Math.hypot(w, h) / 2 + 0.25 * m);
    offsets.push(0, 0);
    incoming = 1;
    outgoing = 1;
    glass = 1;
  } else if (mode === 'surge') {
    // A diagonal surge catches two smaller leading drops. All three
    // sample the same page, so the type stays still as the glass moves.
    const travel = ease(p);
    const x = w * mix(-0.035, 0.5, travel);
    const y = h * mix(1.02, 0.5, travel);
    const radius = (Math.hypot(w, h) / 2 + 0.08 * m) * ramp(p, 0.02, 0.98);
    merge = ((mergeStrength.surge * m) / h) * ramp(p, 0.04, 0.4);
    if (radius > 0.5) {
      add(x, y, radius);
      offsets.push(0, 0);
    }
    function crest(start: number, endX: number, endY: number, size: number) {
      const u = ramp(p, start, 0.7);
      const cx = w * mix(0.025, endX, u);
      const cy = h * mix(0.955, endY, u);
      const r = size * m * ramp(p, start, 0.48);
      if (r <= 0.5 || radius >= Math.hypot(cx - x, cy - y) + r + merge * h)
        return;
      add(cx, cy, r);
      offsets.push(0, 0);
    }
    for (const drop of droplets.surge) {
      if (blobs.length >= 16) break;
      crest(drop.start, drop.x, drop.y, drop.size);
    }
    incoming = 1;
    outgoing = 1;
    glass = blobs.length ? 1 : 0;
  } else if (mode === 'breakup') {
    merge = (m / h) * mix(mergeStrength.breakupStart, mergeStrength.breakupEnd, ease(p));
    breakup(w, h, p, (x, y, radius, dx, dy) => {
      add(x, y, radius);
      offsets.push(dx / h, -dy / h);
    });
    incoming = 1;
    outgoing = blobs.length ? 1 : 0;
    glass = outgoing;
  } else {
    // One zero-radius anchor supplies the foreground translation to all backends.
    add(w / 2, h / 2, 0);
    merge = 0.000001;
    if (mode === 'stack') {
      const overscan = Math.min(32, m * 0.05);
      const top = h * (1 - t) - overscan * ramp(t, 0.84, 1);
      const corner = Math.min(radiusConfig.stackCornerPx, m * 0.055) * Math.sin(Math.PI * t);
      motion[0] = 1;
      motion[1] = 1 - top / h;
      motion[3] = corner / h;
      offsets.push(0, t - 1);
      scale = mix(1, scales.stack, t);
    } else {
      motion[0] = 2;
      offsets.push(0, 0);
    }
    incoming = 1;
    outgoing = 1;
    glass = ramp(progress, 0, 0.07);
  }

  const shadow =
    mode === 'breakup'
      ? 1 - ramp(p, 0.6, 0.95)
      : ramp(progress, 0, 0.12) * (1 - ramp(progress, sheet ? 0.88 : 0.8, 1));
  const count = blobs.length;
  while (circles.length < 64) circles.push(0);
  return {
    mode,
    frame,
    motion,
    reveal,
    offsets,
    circles,
    count,
    merge: Math.max(0.000001, merge),
    blobs,
    scale,
    outgoing: rewind ? incoming : outgoing,
    incoming: rewind ? outgoing : incoming,
    glass,
    shadow,
  };
}
