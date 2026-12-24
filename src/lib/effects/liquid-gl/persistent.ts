import type { Lens } from 'liquid-gl';
import { createBackgroundUpdater } from './live-background.ts';

type Renderer = NonNullable<Lens['renderer']>;
let current: { canvas: HTMLCanvasElement; rect: DOMRect } | undefined;
let revision = 0;
const persistent = new Set<Renderer>();

// Width can change during the spring. Keep the full horizontal strip, including
// the optical margins already calculated by liquidGL for the fixed toolbar.
export function transitionSampleHeight(top: number, height: number) {
  let bottom = 0;
  for (const renderer of persistent) {
    if (!renderer._videoSampleAreas?.length) return height;
    for (const area of renderer._videoSampleAreas) {
      bottom = Math.max(bottom, area.top + area.height - top);
    }
  }
  return Math.min(height, Math.ceil(bottom));
}

export function publishTransitionFrame(canvas: HTMLCanvasElement, rect: DOMRect) {
  current = { canvas, rect };
  revision++;
}
export function clearTransitionFrame() { current = undefined; }
export function hasTransitionFrame() { return !!current; }

// Version-specific adapter for liquid-gl 3.0.0. No npm files are modified.
export function attachTransitionBackground(renderer: Renderer) {
  if (!renderer.canvas.closest('[data-transition-persistent]')) return () => {};
  const update = createBackgroundUpdater();
  const original = renderer._updateDynamicVideos;
  const needs = renderer._needsFrame;
  if (!original || !needs || !renderer.render) {
    console.warn('Liquid Glass transition background adapter unavailable');
    return () => {};
  }
  persistent.add(renderer);
  const capture = renderer.captureSnapshot;
  const captureSnapshot = function(this: Renderer) {
    if (current && this.hasTexture) return Promise.resolve(false);
    return capture.call(this);
  };
  renderer.captureSnapshot = captureSnapshot;
  let uploaded = -1;
  let snapshot: HTMLCanvasElement | undefined;
  const videos = function(this: Renderer) {
    if (!current) {
      snapshot = undefined;
      return original.call(this);
    }
    // An async DOM snapshot can finish while the same frame is still on screen.
    // Cover the whole strip so a widening lens never reaches incoming pixels.
    if (this.hasTexture && (uploaded !== revision || snapshot !== this.staticSnapshotCanvas)) {
      update(current.canvas, this, current.rect, [current.rect]);
      snapshot = this.staticSnapshotCanvas;
      uploaded = revision;
    }
    // Do not let incoming DOM/video patches overwrite the visible transition.
    return false;
  };
  const needsFrame = function(this: Renderer, ...args: unknown[]) {
    const result = needs.apply(this, args);
    return result || (!!current && (uploaded !== revision || snapshot !== this.staticSnapshotCanvas));
  };
  renderer._updateDynamicVideos = videos;
  renderer._needsFrame = needsFrame;
  return () => {
    persistent.delete(renderer);
    if (renderer.captureSnapshot === captureSnapshot) renderer.captureSnapshot = capture;
    if (renderer._updateDynamicVideos === videos) renderer._updateDynamicVideos = original;
    if (renderer._needsFrame === needsFrame) renderer._needsFrame = needs;
  };
}
