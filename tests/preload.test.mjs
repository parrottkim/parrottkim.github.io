import assert from "node:assert/strict";
import test from "node:test";
import { createPreload } from "../src/lib/bootstrap/preload.ts";

test("initial resources can finish in any order, including before mount", async () => {
  const preload = createPreload();
  const landscape = preload.register(9);
  const fonts = preload.register();
  const progress = [];
  fonts();
  const done = preload.wait((value) => progress.push(value));
  landscape(0.5);
  landscape(0.25);
  landscape(NaN);
  assert.deepEqual(progress, [0.1, 0.55]);
  landscape();
  landscape();
  await done;
  assert.deepEqual(progress, [0.1, 0.55, 1]);
  assert.equal(preload.revealed, false);
  preload.reveal();
  assert.equal(preload.revealed, true);
  preload.register()(0.25);
  assert.deepEqual(progress, [0.1, 0.55, 1]);
});

test("an empty route does not wait on a different layout's models", async () => {
  const home = createPreload();
  home.register();
  const about = createPreload();
  await about.wait((value) => assert.equal(value, 1));
  about.reveal();
  assert.equal(home.revealed, false);
});

test("fallback releases a stalled startup and ignores late asset callbacks", async () => {
  const preload = createPreload();
  const terrain = preload.register(9);
  const progress = [];
  const done = preload.wait(value => progress.push(value));
  terrain(0.5);
  preload.reveal();
  await done;
  terrain();
  preload.reveal();
  assert.equal(preload.revealed, true);
  assert.deepEqual(progress, [0, 0.5]);
});
