import assert from "node:assert/strict";
import test from "node:test";
import { createSkyCycle } from "../src/lib/hero/sky-cycle.ts";

test("twilight advances evenly between gentle starts and stops", () => {
  const sky = createSkyCycle(false);
  sky.setDark(true);
  const frames = Array.from({ length: 49 }, (_, i) => sky.advance(i * 100, true));
  assert.equal(frames[0], 0);
  assert.equal(frames[24], 0.5);
  assert.equal(frames[48], 1);
  assert.equal(sky.animating, false);
  assert.ok(frames[1] < 0.005);
  assert.ok(frames[47] > 0.995);
  for (let i = 8; i < 40; i++) {
    assert.ok(Math.abs(frames[i + 1] - frames[i] - 1 / (48 * 0.84)) < 1e-10);
  }
});

test("reversing a sunrise retraces the same sky and reduced motion settles immediately", () => {
  const sky = createSkyCycle(true);
  sky.setDark(false);
  const frames = Array.from({ length: 18 }, (_, i) => sky.advance(i * 100, true));
  sky.setDark(true);
  assert.equal(sky.sweep, -1);
  assert.equal(sky.advance(1800, true), frames[17]);
  assert.equal(sky.advance(1900, true), frames[16]);
  assert.equal(sky.advance(2000, false), 1);
  assert.equal(sky.animating, false);
  sky.setDark(false);
  assert.equal(sky.advance(2100, false), 0);
});
