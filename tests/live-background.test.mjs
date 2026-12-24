import assert from "node:assert/strict";
import test from "node:test";
import { createBackgroundUpdater, createLiveBackgrounds } from "../src/lib/effects/liquid-gl/live-background.ts";

test("live glass copies only the visible lens region at the snapshot scale", t => {
  const draws = [], uploads = [];
  const ctx = { clearRect() {}, drawImage: (...args) => draws.push(args) };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => delete globalThis.document);
  const update = createBackgroundUpdater();
  const source = {
    width: 800, height: 600,
    getBoundingClientRect: () => ({ left: 10, top: 20, right: 410, bottom: 320, width: 400, height: 300 }),
  };
  const renderer = {
    snapshotTarget: { getBoundingClientRect: () => ({ left: 0, top: -10 }) },
    scaleFactor: 1.5, textureWidth: 615, textureHeight: 495,
    _videoSampleAreas: [
      { left: 110, top: 120, width: 80, height: 40 },
      { left: 390, top: 300, width: 100, height: 60 },
      { left: 600, top: 100, width: 100, height: 50 },
    ],
    backend: { uploadRegion: (x, y, patch) => uploads.push([x, y, patch.width, patch.height]) },
  };
  update(source, renderer);
  assert.equal(draws.length, 0);
  renderer.hasTexture = true;
  update(source, renderer);
  assert.deepEqual(draws, [
    [source, 200, 200, 160, 80, 0, 0, 120, 60],
    [source, 760, 560, 40, 40, 0, 0, 30, 30],
  ]);
  assert.deepEqual(uploads, [[165, 195, 120, 60], [585, 465, 30, 30]]);
});

test("global lenses follow new canvases across routes and ignore their own output", t => {
  const listeners = new Map(), frames = new Map(), uploads = [];
  let id = 0;
  class Canvas {
    isConnected = true;
    width = 200;
    height = 100;
    constructor(name, excluded = "") {
      this.name = name;
      this.excluded = excluded;
    }
    closest(selector) {
      return this.excluded && selector.includes(this.excluded) ? this : null;
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 };
    }
  }
  const hero = new Canvas("hero");
  const other = new Canvas("other-route");
  const ignored = [
    new Canvas("overlay", ".transition-host"),
    new Canvas("static grid", "[data-page-background]"),
    new Canvas("glass", "[data-transition-glass]"),
    new Canvas("ignored", "[data-liquid-ignore]"),
    new Canvas("content", ".liquid-header"),
  ];
  let contents = [hero, ...ignored];
  const events = {
    addEventListener(name, fn) { listeners.set(name, fn); },
    removeEventListener(name) { listeners.delete(name); },
  };
  const patch = { getContext: () => ({
    clearRect() {},
    drawImage(source) { patch.source = source.name; },
  }) };
  const globals = {
    HTMLCanvasElement: Canvas,
    window: events,
    document: { ...events, querySelectorAll: () => contents, createElement: () => patch },
    requestAnimationFrame(cb) { frames.set(++id, cb); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
  };
  Object.assign(globalThis, globals);
  t.after(() => { for (const key of Object.keys(globals)) delete globalThis[key]; });
  function tick() {
    assert.equal(frames.size, 1);
    const [key, cb] = frames.entries().next().value;
    frames.delete(key);
    cb();
  }
  const renderer = name => ({
    hasTexture: true, scaleFactor: 1, textureWidth: 200, textureHeight: 100,
    snapshotTarget: hero,
    _videoSampleAreas: [{ left: 5, top: 10, width: 100, height: 50 }],
    backend: { uploadRegion(x, y, canvas) { uploads.push([name, canvas.source]); } },
  });
  const header = renderer("header"), button = renderer("button");
  const live = createLiveBackgrounds();
  const targets = ".liquid-header, .liquid-button, [data-liquid-gl]";
  live.sync(new Set([header, button, null]), targets);
  listeners.get("liquid-background-frame")({ target: hero });
  assert.deepEqual(uploads, [["header", "hero"], ["button", "hero"]]);
  tick();
  assert.equal(frames.size, 0);
  uploads.length = 0;
  contents = [other, ...ignored];
  live.sync(new Set([header]), targets);
  listeners.get("liquid-background-frame")({ target: hero });
  tick();
  tick();
  assert.deepEqual(uploads, [["header", "other-route"], ["header", "other-route"]]);
  live.destroy();
  assert.equal(frames.size, 0);
  assert.equal(listeners.size, 0);
});
