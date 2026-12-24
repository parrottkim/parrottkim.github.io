import assert from "node:assert/strict";
import test from "node:test";
import { navigationItems, navigationIndex, nextNavigationItem } from "../src/lib/navigation.ts";
import { resolveTransition } from "../src/lib/effects/liquid-transition/direction.ts";

test("Continue and direct menu jumps use the same order without prior visits", () => {
  const paths = navigationItems.map(item => item.href);
  assert.equal(new Set(paths).size, paths.length);
  for (const [i, from] of paths.entries()) {
    assert.equal(nextNavigationItem(from).href, paths[(i + 1) % paths.length]);
    for (const [j, to] of paths.entries()) {
      assert.equal(resolveTransition(from, to).reverse, j < i, from + " -> " + to);
    }
  }
  assert.equal(resolveTransition("/contact", "/about/").reverse, true);
  assert.equal(resolveTransition("/about/", "/contact").reverse, false);
});

test("detail pages inherit their section and unrelated path prefixes do not match", () => {
  assert.equal(navigationIndex("/works/item"), navigationIndex("/works"));
  assert.equal(navigationIndex("/works-extra"), -1);
  assert.equal(resolveTransition("/contact", "/works/item").reverse, true);
  assert.equal(resolveTransition("/works/item", "/works/").reverse, true);
  assert.equal(resolveTransition("/works", "/works/item").reverse, false);
  assert.equal(resolveTransition("/works", "/unlisted").reverse, false);
  assert.equal(resolveTransition("/unlisted/item", "/unlisted").reverse, true);
  assert.equal(nextNavigationItem("/unlisted"), undefined);
});

test("history direction overrides menu order except for Hero", () => {
  assert.equal(resolveTransition("/about", "/contact", -2).reverse, true);
  assert.equal(resolveTransition("/contact", "/about", 2).reverse, false);
  assert.deepEqual(resolveTransition("/contact", "/", 1), { mode: "converge", reverse: true });
  assert.deepEqual(resolveTransition("/", "/about", -1), { mode: "converge", reverse: false });
});
