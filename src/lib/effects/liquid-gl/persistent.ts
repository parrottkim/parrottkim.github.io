import type { Lens } from 'liquid-gl';
import { createBackgroundUpdater } from './live-background.ts';

type Renderer = NonNullable<Lens['renderer']>;
type Strip = { canvas: HTMLCanvasElement; rect: DOMRect };
let current: Strip[] | undefined;
let revision = 0;
let epoch = 0;
let releasing = false;
const adapters = new Map<Renderer, { paint(): void; refresh(): Promise<unknown> }>();
export function transitionSampleBands(_top: number, height: number) {
  return [{ top: 0, bottom: height }];
}
export function publishTransitionFrame(strips: Strip[]) {
  if (!current || releasing) epoch++;
  releasing = false;
  current = strips;
  revision++;
  for (const adapter of adapters.values()) {
    try { adapter.paint(); } catch (error) { console.warn("Liquid glass frame skipped", error); }
  }
}
export function clearTransitionFrame() {
  epoch++;
  current = undefined;
  releasing = false;
}
export function hasTransitionFrame() { return !!current; }
export function isTransitionRenderer(renderer: Renderer) { return adapters.has(renderer); }

// Keep the last presented frame on screen until the DOM snapshot is ready.
// A cancelled navigation cannot release a newer frame.
export async function handoffTransitionFrame(commit: () => void) {
  const token = epoch;
  releasing = true;
  try {
    await Promise.all([...adapters.values()].map(adapter => adapter.refresh()));
  } catch (error) {
    if (token !== epoch || !releasing) return;
    releasing = false;
    revision++;
    for (const adapter of adapters.values()) adapter.paint();
    throw error;
  }
  {
    if (token === epoch && releasing) {
      clearTransitionFrame();
      commit();
      for (const adapter of adapters.values()) adapter.paint();
    }
  }
}

export function attachTransitionBackground(renderer: Renderer, persistent = !!renderer.canvas.closest('[data-transition-persistent]')) {
  if (!persistent || adapters.has(renderer)) return () => {};
  const original = renderer._updateDynamicVideos;
  const needs = renderer._needsFrame;
  const render = renderer.render;
  const capture = renderer.captureSnapshot;
  if (!original || !needs || !render || !capture) return () => {};
  const updates: ReturnType<typeof createBackgroundUpdater>[] = [];
  let uploaded = -1;
  let snapshot: HTMLCanvasElement | undefined;
  let pending: Promise<boolean | undefined> | undefined;
  let finalCaptureEpoch = -1;
  let readyEpoch = -1;
  let detached = false;
  function upload() {
    if (!current || !renderer.hasTexture) return;
    if (uploaded === revision && snapshot === renderer.staticSnapshotCanvas) return;
    current.forEach(({ canvas, rect }, index) => {
      const update = updates[index] ??= createBackgroundUpdater();
      update(canvas, renderer, rect, [rect]);
    });
    uploaded = revision;
    snapshot = renderer.staticSnapshotCanvas;
  }
  function startCapture() {
    if (pending) return pending;
    const task = Promise.resolve().then(() => capture.call(renderer));
    pending = task;
    const done = () => {
      if (pending === task) pending = undefined;
      uploaded = -1;
      if (!detached && current && (finalCaptureEpoch !== epoch || !releasing)) {
        try { paint(); } catch (error) { console.warn("Liquid glass frame skipped", error); }
      }
    };
    void task.then(done, done);
    return task;
  }
  const captureSnapshot = function() {
    if (current && renderer.hasTexture) return Promise.resolve(false);
    return startCapture();
  };
  const videos = function(this: Renderer) {
    if (!current) return original.call(this);
    if (!releasing) {
      try { upload(); } catch (error) { console.warn("Liquid glass upload failed", error); }
    }
    return false;
  };
  const needsFrame = function(this: Renderer, ...args: unknown[]) {
    return needs.apply(this, args) || (!!current && uploaded !== revision);
  };
  const guardedRender = function(this: Renderer) {
    if (current && !releasing) {
      try { upload(); } catch (error) { console.warn("Liquid glass upload failed", error); }
    }
    return render.call(this);
  };
  function paint() { guardedRender.call(renderer); }
  async function refresh() {
    const token = epoch;
    if (pending) await pending.catch(() => undefined);
    if (detached || token !== epoch || !releasing) return;
    finalCaptureEpoch = token;
    try {
      const result = await startCapture();
      if (token === epoch && releasing) {
        if (result === false) throw new Error("Final glass snapshot unavailable");
        readyEpoch = token;
      }
    }
    finally { if (finalCaptureEpoch === token) finalCaptureEpoch = -1; }
  }
  renderer.captureSnapshot = captureSnapshot;
  renderer._updateDynamicVideos = videos;
  renderer._needsFrame = needsFrame;
  renderer.render = guardedRender;
  adapters.set(renderer, { paint, refresh });
  if (current) paint();
  return () => {
    detached = true;
    adapters.delete(renderer);
    if (renderer.captureSnapshot === captureSnapshot) renderer.captureSnapshot = capture;
    if (renderer._updateDynamicVideos === videos) renderer._updateDynamicVideos = original;
    if (renderer._needsFrame === needsFrame) renderer._needsFrame = needs;
    if (renderer.render === guardedRender) renderer.render = render;
  };
}
