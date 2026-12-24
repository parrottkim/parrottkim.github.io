import { droplets } from '../config.js';
import type { RenderScene } from './types.js';
// The CSS fallback clips the entire field in one pass instead of creating
// hundreds of DOM nodes. Distances match motion.js in viewport-height units.
function hash(id: number, seed: number) {
  const value = id * 0.1031 + 0.47 + seed;
  const f = value - Math.floor(value);
  return (f * (f + 7.13) * 3.17) % 1;
}
function step(a: number, b: number, value: number) {
  const u = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

export function heroTiles(w: number, h: number, s: RenderScene, visit: (x: number, y: number, width: number, height: number, corner: number, showRim: boolean) => void) {
  const [kind, time, , unit] = s.motion;
  const pitch = unit * h;
  const grain = (id: number) => hash(id, s.circles[0]);
  if (kind === 4) {
    const rows = Math.ceil(h / pitch),
      dy = h / rows;
    for (let col = 0; col * pitch < w; col++) {
      const speed = 3.55 + 1.05 * grain(col);
      const first = Math.max(
        0.31 + 0.054 * grain(3 * col),
        (1 + 0.5 / rows) / speed + (0.4 * 0.59) / rows,
      );
      const interval = (0.9 - first) / rows;
      for (let row = 0; row < rows; row++) {
        const key = grain(11 * col + 7 * row + 0.37 * row * col);
        const delay = 0.8 * (grain(key * 71 + row) - 0.5) * interval;
        const age = time - first - row * interval - delay;
        const y = h - (row + 0.5) * dy - Math.max(0, -age) * speed * h;
        if (y + dy / 2 <= 0) break;
        const settle = step(0, 0.1, age);
        const initial = (droplets.rain.minRadius + (droplets.rain.maxRadius - droplets.rain.minRadius) * key) * dy;
        const r = initial + (0.51 * Math.hypot(pitch, dy) - initial) * settle;
        const drift = 0.68 * (grain(53 * key + col) - 0.5) * (1 - settle);
        const x = (col + 0.5 + drift) * pitch;
        visit(x - r, y - r, 2 * r, 2 * r, r, settle < 0.9);
      }
    }
  } else {
    for (let row = 0; row * pitch < h; row++) {
      const stagger = grain(row + 3);
      for (let col = 0; (col - stagger) * pitch < w; col++) {
        const x = (col + 0.5 - stagger) * pitch,
          y = (row + 0.5) * pitch;
        const start =
          0.46 * Math.min(1, y / h) + 0.18 * grain(row * 13 + col * 5);
        const release = step(start, start + 0.36, time);
        const r = pitch * droplets.dissolve.radius * (1 - release);
        const dx = (grain(col * 19 + row * 3) - 0.5) * 0.66 * pitch * release;
        const dy = (grain(row * 17 + col * 11) - 0.5) * 0.66 * pitch * release;
        if (r > 0.5)
          visit(x + dx - r, y + dy - r, 2 * r, 2 * r, r, release > 0.12);
      }
    }
  }
}

export function drawHeroTiles(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, s: RenderScene, w: number, h: number) {
  const mask = new Path2D(),
    rims = new Path2D();
  heroTiles(w, h, s, (x, y, width, height, corner, showRim) => {
    mask.roundRect(x, y, width, height, corner);
    if (showRim) rims.roundRect(x, y, width, height, corner);
  });
  ctx.save();
  ctx.clip(mask);
  ctx.drawImage(src, 0, 0, w, h);
  ctx.drawImage(s.ink, 0, 0, w, h);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.78)';
  ctx.shadowColor = '#25344977';
  ctx.shadowBlur = 3;
  ctx.stroke(rims);
  ctx.restore();
}
