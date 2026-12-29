import assert from "node:assert/strict";
import test from "node:test";
import { press } from "../src/lib/effects/ui/press.ts";
import { selectionShape, springs, stepSpring } from "../src/lib/effects/ui/spring-motion.ts";

test("navigation settles at the same dimensions at 30, 60 and 120 Hz", () => {
  for (const hz of [30, 60, 120]) {
    let state = { position: 0, velocity: 0 };
    let peak = 0;
    for (let i = 0; i < hz; i++) {
      state = stepSpring(state, 1, 1 / hz, springs.expand);
      peak = Math.max(peak, state.position);
    }
    assert.ok(peak > 1 && peak < 1.02);
    assert.deepEqual(state, { position: 1, velocity: 0 });
    for (let i = 0; i < hz; i++) {
      state = stepSpring(state, 0, 1 / hz, springs.collapse);
      assert.ok(state.position >= 0);
    }
    assert.deepEqual(state, { position: 0, velocity: 0 });
  }
});

test("reversing mid-expansion preserves velocity and returns to the circle", () => {
  const start = stepSpring({ position: 0, velocity: 0 }, 1, 0.08, springs.expand);
  const next = stepSpring(start, 0, 0.001, springs.collapse);
  assert.ok(next.position > start.position && next.velocity > 0);
  const end = stepSpring(next, 0, 0.8, springs.collapse);
  assert.deepEqual(end, { position: 0, velocity: 0 });
});

test("selection can change destination during travel and settle at a different width", () => {
  let center = stepSpring({ position: 50, velocity: 0 }, 240, 0.072, springs.selection);
  let width = stepSpring({ position: 72, velocity: 0 }, 85, 0.072, springs.selection);
  assert.ok(center.position > 50 && center.position < 240 && center.velocity > 0);
  assert.ok(width.position > 72 && width.position < 85);
  for (let i = 0; i < 60; i++) {
    center = stepSpring(center, 24, 1 / 60, springs.selection);
    width = stepSpring(width, 40, 1 / 60, springs.selection);
  }
  assert.deepEqual(center, { position: 24, velocity: 0 });
  assert.deepEqual(width, { position: 40, velocity: 0 });
});

test("press springs compress, rebound and rest across refresh rates", () => {
  for (const hz of [30, 60, 120]) {
    let s = { position: 0, velocity: 9 };
    for (let i = 0; i < hz; i++) s = stepSpring(s, 1, 1 / hz, springs.press);
    assert.deepEqual(s, { position: 1, velocity: 0 });
    let minimum = 0;
    for (let i = 0; i < hz; i++) {
      s = stepSpring(s, 0, 1 / hz, springs.release);
      minimum = Math.min(minimum, s.position);
    }
    assert.ok(minimum < 0 && minimum > -0.15);
    assert.deepEqual(s, { position: 0, velocity: 0 });
  }
});

test("selection deformation is subtle and mirrors on reversal", () => {
  const left = selectionShape(-1000),
    right = selectionShape(1000);
  assert.equal(left.left, right.right);
  assert.equal(left.right, right.left);
  assert.ok(left.scaleX > 1 && left.scaleY < 1);
  assert.ok(selectionShape(5000).scaleX <= 1.055);
  assert.deepEqual(selectionShape(0), { scaleX: 1, scaleY: 1, left: 1, right: 1 });
});

test("press keeps active inputs, gives short taps motion, and resets for reduced motion", (t) => {
  const frames = new Map();
  let id = 0;
  let now = performance.now();
  const reduced = Object.assign(new EventTarget(), { matches: false });
  t.mock.method(globalThis.performance, "now", () => now);
  const globals = {
    window: new EventTarget(),
    matchMedia: () => reduced,
    requestAnimationFrame: callback => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  Object.assign(globalThis, globals);
  t.after(() => Object.keys(globals).forEach(key => delete globalThis[key]));

  const node = Object.assign(new EventTarget(), {
    tagName: "BUTTON",
    offsetWidth: 300,
    classList: { contains: name => name === "liquid-button" },
    style: {},
  });
  function fire(target, type, properties) {
    target.dispatchEvent(Object.assign(new Event(type), properties));
  }
  function advance() {
    const [id, callback] = frames.entries().next().value;
    frames.delete(id);
    callback(now += 16);
  }
  const details = [];
  node.addEventListener("glassmotion", event => details.push([event.detail, event.bubbles]));
  const detach = press(node);
  const pointer = { pointerId: 1, isPrimary: true, button: 0 };
  const enter = { key: "Enter" };
  fire(node, "pointerdown", pointer);
  fire(window, "pointerup", pointer);
  advance();
  assert.ok(Number(node.style.scale.split(" ")[0]) < 1);
  assert.deepEqual(details[0], [true, true]);
  fire(node, "pointerdown", pointer);
  fire(node, "keydown", enter);
  fire(window, "pointercancel", pointer);
  for (let i = 0; frames.size && i < 100; i++) advance();
  assert.equal(node.style.scale, "0.96 0.91");
  assert.equal(frames.size, 0);
  fire(node, "keyup", enter);
  assert.equal(frames.size, 1);
  reduced.matches = true;
  fire(reduced, "change");
  assert.equal(node.style.scale, "");
  assert.equal(frames.size, 0);
  fire(node, "pointerdown", pointer);
  assert.equal(frames.size, 0);
  detach();
  reduced.matches = false;
  fire(node, "keydown", enter);
  assert.equal(frames.size, 0);
});
