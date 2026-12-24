import type { RenderScene } from './types.js';
import { drawHeroTiles } from './canvas-hero.js';
// The fallback uses CSS pixels and a top-left origin.
export function drawSheet(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, s: RenderScene, w: number, h: number) {
  const [kind, phase, , t] = s.motion;
  if (kind === 4 || kind === 5) return drawHeroTiles(ctx, src, s, w, h);
  if (kind !== 1 && kind !== 2) return;
  ctx.save();
  ctx.beginPath();
  if (kind === 1) {
    const top = (1 - phase) * h;
    const u = Math.max(0, Math.min(1, (phase - 0.8) / 0.2));
    const pad = 0.08 * Math.min(w, h) * u * u * (3 - 2 * u);
    ctx.roundRect(-pad, top, w + 2 * pad, 2 * h, t * h);
  } else {
    const m = Math.min(w, h);
    ctx.moveTo(-w, -1);
    for (let i = 0; i <= 128; i++) {
      const y = 1 - i / 128;
      const bend = 0.016 * Math.sin(4.2 * y - 1.6 * phase);
      ctx.lineTo(
        w * t + m * (0.11 * t - 0.055 + Math.sin(Math.PI * t) * bend),
        h * (1 - y),
      );
    }
    ctx.lineTo(-w, h + 1);
    ctx.closePath();
  }
  ctx.save();
  ctx.clip();
  ctx.drawImage(src, 0, 0, w, h);
  ctx.drawImage(s.ink, 0, -s.offsets[1] * h, w, h);
  ctx.restore();
  ctx.shadowColor = '#19253366';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#ffffffda';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

export function drawDrop(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, s: RenderScene, w: number, h: number, { x, y, r }: RenderScene['blobs'][number], i: number) {
  if (r <= 0) return;
  ctx.save();
  ctx.beginPath();
  if (s.frame) {
    const { width, height, corner } = s.frame;
    ctx.roundRect(x - width / 2, y - height / 2, width, height, corner);
  } else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(src, 0, 0, w, h);
  const scale = s.circles[3] || 1;
  ctx.drawImage(
    s.ink,
    ((1 - scale) * w) / 2 + s.offsets[2 * i] * h,
    ((1 - scale) * h) / 2 - s.offsets[2 * i + 1] * h,
    w * scale,
    h * scale,
  );
  ctx.restore();
}

// Bound the CPU pass on displays without GPU support. Cache both snapshots
// until the controller replaces the pages or resizes the viewport.
export function createCanvasLens() {
  const buffer = document.createElement('canvas');
  const context = buffer.getContext('2d', { willReadFrequently: true });
  if (!context) throw Error('Canvas 2D unavailable');
  let revision: number | undefined, before: Uint8ClampedArray, after: Uint8ClampedArray, output: ImageData;
  return (ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, s: RenderScene, w: number, h: number, rev: number) => {
    const [, time, , power] = s.motion;
    if (time === 0 || Math.abs(time) === 1) {
      ctx.drawImage(time === 0 ? src : s.ink, 0, 0, w, h);
      return;
    }
    if (rev !== revision) {
      const ratio = Math.min(1, Math.sqrt(900000 / (src.width * src.height)));
      buffer.width = Math.max(1, Math.round(src.width * ratio));
      buffer.height = Math.max(1, Math.round(src.height * ratio));
      const snapshot = (page: HTMLCanvasElement) => {
        context.drawImage(page, 0, 0, buffer.width, buffer.height);
        return context.getImageData(0, 0, buffer.width, buffer.height).data;
      };
      before = snapshot(src);
      after = snapshot(s.ink);
      output = context.createImageData(buffer.width, buffer.height);
      revision = rev;
    }
    const { width, height } = buffer;
    const cx = width / 2,
      cy = height / 2;
    for (let y = 0, i = 0; y < height; y++) {
      const dy = y + 0.5 - cy;
      const bend = power * (1 - (dy / cy) ** 2);
      for (let x = 0; x < width; x++, i += 4) {
        const dx = x + 0.5 - cx;
        const k = 1 + bend * (1 - (dx / cx) ** 2);
        const stripX = Math.floor(cx + dx * k + time * width);
        const pixels = stripX >= 0 && stripX < width ? before : after;
        const sampleX = Math.max(0, Math.min(width - 1, stripX < 0 ? stripX + width : stripX >= width ? stripX - width : stripX));
        const sampleY = Math.max(0, Math.min(height - 1, Math.floor(cy + dy * k)));
        const j = 4 * (sampleY * width + sampleX);
        for (let c = 0; c < 3; c++) output.data[i + c] = pixels[j + c];
        output.data[i + 3] = 255;
      }
    }
    context.putImageData(output, 0, 0);
    ctx.drawImage(buffer, 0, 0, w, h);
  };
}
