import assert from "node:assert/strict";
import test from "node:test";
import { capturePage } from "../src/lib/effects/liquid-transition/capture.ts";

test("returning to Main waits for the remounted scene before copying its canvas", async (t) => {
  const rect = { left: 0, top: 0, width: 900, height: 600 };
  const scene = { ...rect, closest: () => null, hasAttribute: () => false, getBoundingClientRect: () => rect };
  const host = { clientWidth: rect.width, clientHeight: rect.height };
  let frames = 0;
  const section = {
    isConnected: true,
    querySelector: (selector) => selector === "[data-transition-loading]" && frames < 3 ? scene : null,
    querySelectorAll: selector => selector === "canvas:not([data-liquid-ignore])" ? [scene] : [],
  };
  const content = { getBoundingClientRect: () => rect, querySelector: () => section };
  const copies = [];
  const context = {
    scale() {}, fillRect() {},
    drawImage(layer) { copies.push({ layer, frames }); },
  };
  const globals = {
    window: { devicePixelRatio: 2 },
    document: {
      fonts: { ready: Promise.resolve() },
      createElement: () => ({ style: {}, getContext: () => context }),
      querySelectorAll: () => [],
      createRange: () => ({}),
      createTreeWalker: () => ({ nextNode: () => null }),
    },
    NodeFilter: { SHOW_TEXT: 4 },
    getComputedStyle: () => ({ backgroundColor: "white", opacity: "1" }),
    requestAnimationFrame(callback) {
      frames++;
      queueMicrotask(callback);
      return frames;
    },
  };
  Object.assign(globalThis, globals);
  t.after(() => {
    for (const key of Object.keys(globals)) delete globalThis[key];
  });

  const canvas = await capturePage(content, host);
  assert.equal(canvas.width, 1800);
  assert.equal(canvas.height, 1200);
  assert.equal(copies.length, 1);
  assert.equal(copies[0].layer, scene);
  assert.ok(copies[0].frames >= 3);

  // About and Works mount their button before the global lens is ready.
  frames = 0;
  const glass = { ...scene };
  section.querySelector = selector => selector === "[data-glass-loading]" && frames < 3 ? glass : null;
  const button = { getBoundingClientRect: () => ({ left: 30, top: 50, width: 112, height: 44 }) };
  section.querySelectorAll = selector => selector.includes(".liquid-button") ? [button] : [];
  const tint = "rgba(245, 245, 250, 0.57)";
  globalThis.getComputedStyle = node => ({
    backgroundColor: node === button ? tint : "white", opacity: "1", borderTopLeftRadius: "999px",
  });
  const fills = [];
  context.beginPath = () => {};
  context.roundRect = (...args) => fills.push(args);
  context.fill = () => fills.push(context.fillStyle);
  const grid = { ...scene };
  document.querySelectorAll = selector => selector === "canvas[data-page-background]" ? [grid] : [glass];
  await capturePage(content, host);
  assert.deepEqual(fills, [[30, 50, 112, 44, 22], tint]);
  assert.equal(copies[1].layer, grid);
  assert.equal(copies[2].layer, glass);
  assert.ok(copies[2].frames >= 3);

  // A separate renderer backdrop must not get baked into the moving foreground.
  await capturePage(content, host, true);
  assert.deepEqual(copies.slice(3).map(copy => copy.layer), [glass]);

  const labels = [], shadows = [];
  const styleOf = globalThis.getComputedStyle;
  globalThis.getComputedStyle = node => ({
    ...styleOf(node),
    fontFamily: "Pretendard", fontSize: "16px", fontStyle: "normal", fontWeight: "450",
    boxShadow: "rgba(0, 0, 0, 0.1) 0px 10px 30px 0px, rgba(0, 0, 0, 0.05) 0px 0px 0px 0.5px",
  });
  Object.assign(context, {
    canvas, getTransform: () => ({ a: 2, d: 2 }),
    save() {}, restore() {}, rect() {}, clip() {}, translate() {},
    fill() { shadows.push([this.fillStyle, this.shadowBlur]); },
    measureText: () => ({ fontBoundingBoxAscent: 15, fontBoundingBoxDescent: 5 }),
    fillText(...args) { labels.push([this.textBaseline, ...args]); },
  });
  document.createRange = () => ({
    selectNodeContents() {},
    getBoundingClientRect: () => ({ left: 40, top: 60, width: 74, height: 20 }),
  });
  const nodes = [{ textContent: "Continue", parentElement: button }];
  document.createTreeWalker = () => ({ nextNode: () => nodes.shift() });
  await capturePage(content, host, true);
  assert.deepEqual(labels, [["alphabetic", "Continue", 40, 75]]);
  assert.equal(shadows[0][0], "rgba(0, 0, 0, 0.05)");
  assert.equal(shadows[1][1], 60);
  assert.equal(shadows[2][0], tint);

  section.querySelector = selector => selector === "[data-transition-loading]" ? scene : null;
  frames = 0;
  t.mock.method(performance, "now", () => frames * 3000);
  await assert.rejects(capturePage(content, host), /still loading/);
  assert.equal(copies.length, 5);
});
