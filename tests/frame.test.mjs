import assert from "node:assert/strict";
import test from "node:test";
import {
  requestMotionFrame, requestEffectsFrame, cancelEffectsFrame,
} from "../src/lib/effects/frame.ts";

test("motion is measured in the same frame and cancelled springs stay cancelled", (t) => {
  const frames = [];
  globalThis.requestAnimationFrame = callback => frames.push(callback);
  globalThis.cancelAnimationFrame = () => frames.pop();
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  const order = [];
  requestEffectsFrame(() => order.push("draw"));
  const cancelled = requestMotionFrame(() => order.push("cancelled"));
  requestMotionFrame(() => {
    order.push("press");
    requestEffectsFrame(() => order.push("measure"));
    requestMotionFrame(() => order.push("release"));
  });
  cancelEffectsFrame(cancelled);
  assert.equal(frames.length, 1);
  frames.shift()(16);
  assert.deepEqual(order, ["press", "draw", "measure"]);
  frames.shift()(32);
  assert.deepEqual(order, ["press", "draw", "measure", "release"]);
  assert.equal(frames.length, 0);
  cancelEffectsFrame(requestMotionFrame(() => assert.fail("cancelled before flush")));
  assert.equal(frames.length, 0);
});
