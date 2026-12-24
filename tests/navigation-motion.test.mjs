import assert from "node:assert/strict";
import test from "node:test";
import { stepNavigation, stepSelection } from "../src/lib/components/layout/navigation-motion.ts";

test("navigation settles at the same dimensions at 30, 60 and 120 Hz", () => {
  for (const hz of [30, 60, 120]) {
    let state = { position: 0, velocity: 0 };
    let peak = 0;
    for (let i = 0; i < hz; i++) {
      state = stepNavigation(state.position, state.velocity, true, 1 / hz);
      peak = Math.max(peak, state.position);
    }
    assert.ok(peak > 1 && peak < 1.02);
    assert.deepEqual(state, { position: 1, velocity: 0 });
    for (let i = 0; i < hz; i++) {
      state = stepNavigation(state.position, state.velocity, false, 1 / hz);
      assert.ok(state.position >= 0);
    }
    assert.deepEqual(state, { position: 0, velocity: 0 });
  }
});

test("reversing mid-expansion preserves velocity and returns to the circle", () => {
  const start = stepNavigation(0, 0, true, 0.08);
  const next = stepNavigation(start.position, start.velocity, false, 0.001);
  assert.ok(next.position > start.position && next.velocity > 0);
  const end = stepNavigation(next.position, next.velocity, false, 0.8);
  assert.deepEqual(end, { position: 0, velocity: 0 });
});

test("selection can change destination during travel and settle at a different width", () => {
  let center = stepSelection(50, 0, 240, 0.072);
  let width = stepSelection(72, 0, 85, 0.072);
  assert.ok(center.position > 50 && center.position < 240 && center.velocity > 0);
  assert.ok(width.position > 72 && width.position < 85);
  for (let i = 0; i < 60; i++) {
    center = stepSelection(center.position, center.velocity, 24, 1 / 60);
    width = stepSelection(width.position, width.velocity, 40, 1 / 60);
  }
  assert.deepEqual(center, { position: 24, velocity: 0 });
  assert.deepEqual(width, { position: 40, velocity: 0 });
});
