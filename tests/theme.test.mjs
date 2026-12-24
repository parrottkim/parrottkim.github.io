import assert from "node:assert/strict";
import test from "node:test";
import { theme, toggleTheme } from "../src/lib/theme.ts";

test("scene and layout share the initial theme and follow changes until unmounted", (t) => {
  let update, disconnected = false, observers = 0;
  const root = { dataset: { theme: "dark" } };
  globalThis.document = { documentElement: root };
  globalThis.getComputedStyle = () => ({
    getPropertyValue: () => root.dataset.theme === "dark" ? "#191918" : "#f2f3f4",
  });
  globalThis.MutationObserver = class {
    constructor(callback) { update = callback; observers++; }
    observe(target) { assert.equal(target, root); }
    disconnect() { disconnected = true; }
  };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.getComputedStyle;
    delete globalThis.MutationObserver;
  });
  const lighting = [], background = [];
  const layout = theme.subscribe(value => background.push(value.background));
  const scene = theme.subscribe(value => lighting.push(value.dark));
  toggleTheme();
  assert.equal(root.dataset.theme, "light");
  update();
  scene();
  assert.equal(disconnected, false);
  toggleTheme();
  assert.equal(root.dataset.theme, "dark");
  update();
  layout();
  assert.equal(disconnected, true);
  assert.equal(observers, 1);
  assert.deepEqual(lighting, [true, false]);
  assert.deepEqual(background, ["#191918", "#f2f3f4", "#191918"]);
});
