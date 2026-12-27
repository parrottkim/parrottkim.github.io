import assert from "node:assert/strict";
import test from "node:test";
import { createI18n } from "../src/lib/i18n.ts";
import { browserLocale, localizedPath, pathLocale, stripLocale } from "../src/lib/locale.ts";
import { navigationIndex, navigationItems, nextNavigationItem } from "../src/lib/navigation.ts";
import { resolveTransition } from "../src/lib/effects/liquid-transition/direction.ts";

test("browser preferences use the first supported language and fall back to English", () => {
  assert.equal(browserLocale({ languages: ["ko-KR", "en-US"], language: "ko-KR" }), "ko");
  assert.equal(browserLocale({ languages: ["en-GB", "ko"], language: "en-GB" }), "en");
  assert.equal(browserLocale({ languages: ["ja-JP", "ko-KR"], language: "ja-JP" }), "ko");
  assert.equal(browserLocale({ languages: ["fr"], language: "fr" }), "en");
  assert.equal(browserLocale({ languages: [], language: "ko-KR" }), "ko");
});

test("Korean and English resources cover the same keys and every menu page", () => {
  const i18n = createI18n();
  function keys(resource) {
    return Object.entries(resource).flatMap(([key, value]) => {
      if (typeof value === "object") return keys(value).map(child => key + "." + child);
      assert.ok(typeof value === "string" && value.trim(), key);
      return [key];
    }).sort();
  }
  const ko = keys(i18n.getResourceBundle("ko", "translation"));
  assert.deepEqual(keys(i18n.getResourceBundle("en", "translation")), ko);
  for (const { key } of navigationItems) {
    for (const field of ["title", "description"]) {
      assert.ok(ko.includes(`pages.${key}.${field}`));
    }
  }
});

test("explicit translations stay independent of system language", () => {
  const i18n = createI18n();
  assert.equal(i18n.getFixedT("en")("pages.about.title"), "About | Hyunjin Kim");
  assert.equal(i18n.getFixedT("ko")("pages.about.title"), "소개 | 김현진");
});

test("localized paths preserve menu order, home transitions and detail pages", () => {
  assert.equal(pathLocale("/english"), undefined);
  assert.equal(stripLocale("/korea"), "/korea");
  for (const locale of ["en", "ko"]) {
    const root = localizedPath("/", locale);
    const about = localizedPath("/about", locale);
    assert.equal(pathLocale(root), locale);
    assert.equal(nextNavigationItem(root).href, "/about");
    assert.equal(navigationIndex(root + "works/example"), navigationIndex("/works"));
    assert.deepEqual(resolveTransition(root, about), { mode: "converge", reverse: false });
    assert.deepEqual(resolveTransition(about, root), { mode: "converge", reverse: true });
    assert.equal(resolveTransition(root + "works", about).reverse, true);
  }
});
