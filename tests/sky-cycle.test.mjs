import test from "node:test";
import assert from "node:assert/strict";
import { createSkyCycle } from "../src/lib/components/sections/hero/sky-cycle.ts";

test("Dawn and Moonrise start at their endpoints and reverse from the visible phase", () => {
  for (const dark of [true, false]) {
    const cycle = createSkyCycle(dark);
    assert.equal(cycle.advance(0, true), Number(dark));
    cycle.setDark(!dark);
    for (let t = 0; t < 1100; t += 20) cycle.advance(t, true);
    const halfway = cycle.advance(1100, true);
    assert.ok(Math.abs(halfway - 0.5) < 1e-6);
    cycle.setDark(dark);
    assert.equal(cycle.advance(1116, true), halfway);
    for (let t = 1136; t < 2300; t += 20) cycle.advance(t, true);
    assert.equal(cycle.advance(2300, true), Number(dark));
  }
});

test("reduced motion immediately selects the new sky", () => {
  const cycle = createSkyCycle(false);
  cycle.setDark(true);
  assert.equal(cycle.advance(0, false), 1);
  cycle.setDark(false);
  assert.equal(cycle.advance(16, false), 0);
});

test("both skies enter from the right and a reversal preserves the boundary", () => {
  const cycle = createSkyCycle(false);
  for (const dark of [true, false]) {
    cycle.setDark(dark);
    const direction = dark ? 1 : -1;
    assert.equal(cycle.sweep, direction);
    for (let t = 0; t <= 1100; t += 50) cycle.advance(t, true);
    cycle.setDark(!dark);
    assert.equal(cycle.sweep, direction);
    cycle.setDark(dark);
    cycle.advance(1200, false);
  }
});
