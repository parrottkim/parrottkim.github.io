import test from "node:test";
import assert from "node:assert/strict";
import {
  attachTransitionBackground, clearTransitionFrame, publishTransitionFrame, transitionSampleHeight,
} from "../src/lib/effects/liquid-gl/persistent.ts";

test("expanding navigation samples the visible strip even after a late snapshot", async t => {
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  const uploads = [];
  const capture = async () => true;
  const videos = () => true;
  const needs = () => false;
  const renderer = {
    canvas: { closest: () => true },
    snapshotTarget: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    scaleFactor: 2, textureWidth: 1800, textureHeight: 1200, hasTexture: true,
    backend: { uploadRegion: (...args) => uploads.push(args) },
    captureSnapshot: capture, render: () => assert.fail("duplicate render"),
    _needsFrame: needs, _updateDynamicVideos: videos,
    _videoSampleAreas: [
      { left: 10, top: 20, width: 100, height: 90 },
      { left: 800, top: 20, width: 90, height: 139.5 },
    ],
  };
  const detach = attachTransitionBackground(renderer);
  t.after(() => { clearTransitionFrame(); detach(); delete globalThis.document; });
  assert.equal(transitionSampleHeight(0, 600), 160);
  const frame = { width: 1800, height: 320 };
  const rect = { left: 0, top: 0, width: 900, height: 160, right: 900, bottom: 160 };
  publishTransitionFrame(frame, rect);
  assert.equal(await renderer.captureSnapshot(), false);
  assert.equal(renderer._needsFrame(), true);
  assert.equal(renderer._updateDynamicVideos(), false);
  Object.assign(renderer._videoSampleAreas[1], { left: 500, width: 390 });
  renderer._updateDynamicVideos();
  assert.deepEqual(uploads, [[0, 0, frame]]);
  assert.equal(renderer._needsFrame(), false);
  renderer.staticSnapshotCanvas = {};
  assert.equal(renderer._needsFrame(), true);
  renderer._updateDynamicVideos();
  assert.equal(uploads.length, 2);
  publishTransitionFrame(frame, rect);
  renderer._updateDynamicVideos();
  assert.equal(uploads.length, 3);
  clearTransitionFrame();
  assert.equal(await renderer.captureSnapshot(), true);
  assert.equal(renderer._updateDynamicVideos(), true);
  detach();
  assert.equal(transitionSampleHeight(0, 600), 0);
  assert.equal(renderer.captureSnapshot, capture);
  assert.equal(renderer._needsFrame, needs);
  assert.equal(renderer._updateDynamicVideos, videos);
});
