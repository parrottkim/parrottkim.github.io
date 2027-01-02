import assert from "node:assert/strict";
import test from "node:test";
import { layoutImages } from "../src/lib/effects/renderer/scenes/images.ts";

globalThis.document = {
  createElement: () => ({ getContext: () => ({ roundRect() {}, clip() {}, drawImage() {} }) }),
};
globalThis.getComputedStyle = () => ({
  borderTopLeftRadius: "0px",
  filter: "none",
  objectFit: "cover",
  objectPosition: "50% 50%",
});

function crop(cache, currentSrc, width, height = width) {
  const image = {
    currentSrc,
    dataset: { sceneImage: "static" },
    complete: true,
    naturalWidth: 100,
    naturalHeight: 100,
    getBoundingClientRect: () => ({ width, height, top: 0, left: 0 }),
  };
  const root = { querySelectorAll: () => [image] };
  return layoutImages(root, { width, height, dpr: 1, extra: 0 }, cache).images[0];
}

test("two viewport sets survive node replacement; hits refresh eviction order per scene", () => {
  const cache = new Map();
  const sizes = [320, 640];
  const render = () => sizes.flatMap((size) => ["a", "b", "c"].map((url) => crop(cache, url, size)));
  const first = render();
  assert.equal(new Set(first).size, 6);
  render().forEach((canvas, i) => assert.equal(canvas, first[i]));
  assert.notEqual(crop(new Map(), "a", 320), first[0]);
  assert.equal(crop(cache, "a", 320), first[0]);
  crop(cache, "d", 320);
  assert.equal(cache.size, 6);
  assert.equal(crop(cache, "a", 320), first[0]);
  assert.notEqual(crop(cache, "b", 320), first[1]);
  assert.equal(first[1].width, 320);
});

test("144 MiB RGBA fits exactly; one more pixel evicts oldest", () => {
  const cache = new Map();
  crop(cache, "a", 4096);
  const second = crop(cache, "b", 4096);
  crop(cache, "c", 2048);
  assert.equal(cache.size, 3);
  crop(cache, "d", 1);
  assert.equal(cache.size, 3);
  assert.equal(cache.values().next().value, second);
});
