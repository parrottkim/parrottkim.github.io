import test from "node:test";
import assert from "node:assert/strict";
import { attachTransitionBackground, clearTransitionFrame, publishTransitionFrame } from "../src/lib/effects/liquid-gl/persistent.ts";

test("adapter failure does not escape frame publication; render remains enabled", t => {
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  let renders = 0;
  const renderer = {
    canvas: { closest: () => true }, hasTexture: true,
    snapshotTarget: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    scaleFactor: 1, textureWidth: 100, textureHeight: 100,
    backend: { uploadRegion() { throw Error("upload failure"); } },
    captureSnapshot: async () => true,
    render() { renders++; }, _needsFrame: () => false, _updateDynamicVideos: () => false,
  };
  const detach = attachTransitionBackground(renderer);
  t.after(() => { clearTransitionFrame(); detach(); delete globalThis.document; });
  const rect = { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };
  assert.doesNotThrow(() => publishTransitionFrame([{ canvas: { width: 100, height: 100 }, rect }]));
  assert.equal(renders, 1);
  renderer.render();
  assert.equal(renders, 2);
  clearTransitionFrame();
  renderer.render();
  assert.equal(renders, 3);
});
