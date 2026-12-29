import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { get } from "svelte/store";
import { theme, toggleTheme } from "../src/lib/theme.ts";

test("SSR defaults to light without browser globals", () => {
  assert.deepEqual(get(theme), { dark: false });
});

test("bootstrap and both subscribers share OS theme, toggle, and later OS changes", (t) => {
  let update, disconnected = false, observers = 0, systemChange;
  const root = { dataset: {} };
  const systemTheme = {
    matches: true,
    addEventListener(event, callback) {
      assert.equal(event, "change");
      systemChange = callback;
    },
  };
  globalThis.document = { documentElement: root };
  globalThis.MutationObserver = class {
    constructor(callback) { update = callback; observers++; }
    observe(target, options) {
      assert.equal(target, root);
      assert.deepEqual(options.attributeFilter, ["data-theme"]);
    }
    disconnect() { disconnected = true; }
  };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.MutationObserver;
  });

  const html = readFileSync(new URL("../src/app.html", import.meta.url), "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.ok(html.indexOf(script) < html.indexOf("%sveltekit.head%"));
  runInNewContext(script, {
    document,
    window: { matchMedia(query) {
      assert.equal(query, "(prefers-color-scheme: dark)");
      return systemTheme;
    } },
  });
  assert.equal(root.dataset.theme, "dark");
  const lighting = [], layoutTheme = [];
  const layout = theme.subscribe(value => layoutTheme.push(value));
  const scene = theme.subscribe(value => lighting.push(value.dark));
  toggleTheme();
  assert.equal(root.dataset.theme, "light");
  update();
  update();
  scene();
  assert.equal(disconnected, false);
  toggleTheme();
  assert.equal(root.dataset.theme, "dark");
  update();
  systemTheme.matches = false;
  systemChange();
  assert.equal(root.dataset.theme, "light");
  update();
  layout();
  assert.equal(disconnected, true);
  assert.equal(observers, 1);
  assert.deepEqual(lighting, [true, false]);
  assert.deepEqual(layoutTheme, [{ dark: true }, { dark: false }, { dark: true }, { dark: false }]);
});
