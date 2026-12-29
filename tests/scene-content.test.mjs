import assert from "node:assert/strict";
import test from "node:test";
import { syncImages } from "../src/lib/effects/renderer/scenes/images.ts";
import { GlyphAtlas } from "../src/lib/effects/renderer/scenes/text.ts";

test("scene labels preserve the font baseline at native DPR and reuse their glyphs", (t) => {
  const rect = { left: 40, top: 60, width: 74, height: 20 };
  const node = { nodeType: 3, textContent: "Continue" };
  const label = { childNodes: [node] };
  const draws = [];
  const ctx = {
    measureText: () => ({
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: 74,
      actualBoundingBoxAscent: 12,
      actualBoundingBoxDescent: 3,
      fontBoundingBoxAscent: 15,
      fontBoundingBoxDescent: 5,
    }),
    setTransform(...args) { this.transform = args; },
    resetTransform() {},
    fillText(text, x, y) { draws.push([text, x, y, ...this.transform]); },
  };
  const globals = {
    document: {
      documentElement: { lang: "en" },
      createElement: () => ({ getContext: () => ctx }),
      createRange: () => ({ setStart() {}, setEnd() {}, getClientRects: () => [rect] }),
    },
    Node: { TEXT_NODE: 3 },
    getComputedStyle: () => ({
      color: "rgb(20, 30, 40)", fontStyle: "normal", fontWeight: "450",
      fontSize: "16px", fontFamily: "Pretendard", letterSpacing: "normal",
    }),
  };
  Object.assign(globalThis, globals);
  t.after(() => {
    for (const key of Object.keys(globals)) delete globalThis[key];
  });
  const root = { querySelectorAll: () => [label] };
  const size = { width: 900, height: 600, dpr: 2, extra: 10 };
  const atlas = new GlyphAtlas();
  const vertices = atlas.layout(root, size, []);
  assert.deepEqual(draws, [["Continue", 0, 0, 2, 0, 0, 2, 2, 26]]);
  const baseline = (1 - vertices[1]) * size.height / 2 + 26 / size.dpr - size.extra;
  assert.ok(Math.abs(baseline - 75) < 0.001);
  assert.deepEqual(atlas.layout(root, size, []), vertices);
  assert.equal(draws.length, 1);
  atlas.layout(root, { ...size, dpr: 1 }, []);
  assert.equal(draws.length, 2);
});

test("scene image textures follow the new route without reuploading shared sources", () => {
  const old = {}, shared = {}, next = {};
  const textures = new Map([[old, 1], [shared, 2]]);
  const released = [];
  const upload = (source) => {
    assert.equal(source, next);
    return 3;
  };
  const release = (texture) => released.push(texture);
  syncImages(textures, [shared, next], upload, release);
  assert.deepEqual([...textures], [[shared, 2], [next, 3]]);
  assert.deepEqual(released, [1]);
  syncImages(textures, [], upload, release);
  assert.equal(textures.size, 0);
  assert.deepEqual(released, [1, 2, 3]);
});
