import { requestEffectsFrame, cancelEffectsFrame } from "../core/frame.ts";
import type { Lens } from "liquid-gl";

// liquidGL's DOM animation tracker ignores canvas pixels. Reuse the sampling
// bounds it computes for live media, including the bevel and blur margins.
export function createBackgroundUpdater() {
  const patch = document.createElement("canvas");
  const ctx = patch.getContext("2d");

  return (source: HTMLCanvasElement, renderer: NonNullable<Lens["renderer"]>, bounds?: DOMRect,
    areas = renderer._videoSampleAreas) => {
    if (!ctx || !renderer.hasTexture || !renderer.backend?.uploadRegion ||
        !areas?.length) return;
    const rect = bounds ?? source.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const root = renderer.snapshotTarget.getBoundingClientRect();
    const scale = renderer.scaleFactor;
    const sx = source.width / rect.width;
    const sy = source.height / rect.height;
    for (const area of areas) {
      const x = Math.max(0, Math.ceil((rect.left - root.left) * scale),
        Math.floor((area.left - root.left) * scale));
      const y = Math.max(0, Math.ceil((rect.top - root.top) * scale),
        Math.floor((area.top - root.top) * scale));
      const w = Math.min(renderer.textureWidth, Math.floor((rect.right - root.left) * scale),
        Math.ceil((area.left + area.width - root.left) * scale)) - x;
      const h = Math.min(renderer.textureHeight, Math.floor((rect.bottom - root.top) * scale),
        Math.ceil((area.top + area.height - root.top) * scale)) - y;
      if (w <= 0 || h <= 0) continue;
      if (w === source.width && h === source.height && sx === scale && sy === scale) {
        renderer.backend.uploadRegion(x, y, source);
        continue;
      }
      if (patch.width !== w) patch.width = w;
      if (patch.height !== h) patch.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(source, (x / scale + root.left - rect.left) * sx,
        (y / scale + root.top - rect.top) * sy, w / scale * sx, h / scale * sy,
        0, 0, w, h);
      renderer.backend.uploadRegion(x, y, patch);
    }
  };
}

// Any page canvas is live by default. Producers that signal completed frames
// can skip idle uploads, including when the lens lives outside their section.
export function createLiveBackgrounds(skip: (renderer: NonNullable<Lens["renderer"]>) => boolean = () => false) {
  const update = createBackgroundUpdater();
  const renderers = new Set<NonNullable<Lens["renderer"]>>();
  const sources = new Set<HTMLCanvasElement>();
  const automatic = new Set<HTMLCanvasElement>();
  const signalled = new WeakSet<HTMLCanvasElement>();
  let frame = 0;
  let refreshAll = false;

  function paint(source: HTMLCanvasElement) {
    if (!source.isConnected || !source.width || !source.height) return;
    if (source.checkVisibility && !source.checkVisibility({
      opacityProperty: true, visibilityProperty: true,
    })) return;
    for (const renderer of renderers) if (!skip(renderer)) update(source, renderer);
  }

  function draw() {
    frame = 0;
    const batch = refreshAll ? sources : automatic;
    refreshAll = false;
    for (const source of batch) paint(source);
    if (automatic.size) schedule();
  }

  function schedule() {
    if (!frame && renderers.size && sources.size) frame = requestEffectsFrame(draw);
  }

  function refresh() {
    refreshAll = true;
    schedule();
  }

  function onFrame(event: Event) {
    const source = event.target;
    if (!(source instanceof HTMLCanvasElement)) return;
    signalled.add(source);
    automatic.delete(source);
    if (sources.has(source)) paint(source);
  }

  document.addEventListener("liquid-background-frame", onFrame);
  document.addEventListener("scroll", refresh, true);
  window.addEventListener("resize", refresh);

  return {
    sync(active: Set<Lens["renderer"]>, targets: string) {
      renderers.clear();
      sources.clear();
      automatic.clear();
      for (const renderer of active) {
        if (renderer) renderers.add(renderer);
      }
      if (!renderers.size) return;
      for (const source of document.querySelectorAll("canvas")) {
        if (source.closest("[data-liquid-ignore], .transition-host, [data-transition-glass], [data-page-background]") ||
            source.closest(targets)) continue;
        sources.add(source);
        if (!signalled.has(source)) automatic.add(source);
      }
      refresh();
    },
    destroy() {
      cancelEffectsFrame(frame);
      document.removeEventListener("liquid-background-frame", onFrame);
      document.removeEventListener("scroll", refresh, true);
      window.removeEventListener("resize", refresh);
      renderers.clear();
      sources.clear();
      automatic.clear();
    },
  };
}
