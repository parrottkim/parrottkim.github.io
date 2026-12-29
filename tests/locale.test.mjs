import assert from "node:assert/strict";
import test from "node:test";
import { messages, browserLocale, pathLocale, stripLocale } from "../src/lib/locale.ts";
import { navigationIndex, navigationItems, navigationRoute, nextNavigationItem } from "../src/lib/navigation.ts";
import { resolveTransition } from "../src/lib/effects/liquid-transition/direction.ts";

test("browser preferences use the first supported language and fall back to English", () => {
  assert.equal(browserLocale({ languages: ["ko-KR", "en-US"], language: "ko-KR" }), "ko");
  assert.equal(browserLocale({ languages: ["en-GB", "ko"], language: "en-GB" }), "en");
  assert.equal(browserLocale({ languages: ["ja-JP", "ko-KR"], language: "ja-JP" }), "ko");
  assert.equal(browserLocale({ languages: ["fr"], language: "fr" }), "en");
  assert.equal(browserLocale({ languages: [], language: "ko-KR" }), "ko");
});

test("Korean and English resources cover the same keys and every menu page", () => {
  function keys(resource) {
    return Object.entries(resource).flatMap(([key, value]) => {
      if (typeof value === "object") return keys(value).map(child => key + "." + child);
      assert.ok(typeof value === "string" && value.trim(), key);
      return [key];
    }).sort();
  }
  const ko = keys(messages.ko);
  assert.deepEqual(keys(messages.en), ko);
  for (const { key } of navigationItems) {
    const fields = ["title", "description"];
    if (key === "about") {
      fields.push("about.heading", "about.body", "experience.heading", "interests.heading");
    } else if (key !== "home") fields.push("heading", "body");
    for (const field of fields) {
      assert.ok(ko.includes(`pages.${key}.${field}`));
    }
  }
});

test("experience translations use stable IDs for matching roles and companies", () => {
  const ko = messages.ko.pages.about.experience.items;
  const en = messages.en.pages.about.experience.items;
  for (const items of [ko, en]) {
    assert.deepEqual(Object.keys(items).sort(), [
      "dan-tech-2020",
      "dan-tech-2024",
      "humilylab",
      "safejibsa",
    ]);
  }
  assert.deepEqual(en.safejibsa, { role: "Frontend Developer", company: "Safejibsa" });
  assert.deepEqual(ko.safejibsa, { role: "프론트엔드 개발자", company: "안전집사" });
});

test("explicit translations stay independent of system language", () => {
  assert.equal(messages.en.pages.about.title, "About | Hyunjin Kim");
  assert.equal(messages.ko.pages.about.title, "소개 | 김현진");
});

test("localized paths preserve menu order, home transitions and detail pages", () => {
  assert.equal(pathLocale("/english"), undefined);
  assert.equal(stripLocale("/korea"), "/korea");
  for (const locale of ["en", "ko"]) {
    const root = `/${locale}/`;
    const about = `/${locale}/about`;
    assert.equal(pathLocale(root), locale);
    assert.equal(nextNavigationItem(root).href, "/about");
    assert.equal(navigationIndex(root + "works/example"), navigationIndex("/works"));
    assert.deepEqual(resolveTransition(root, about), { mode: "converge", reverse: false });
    assert.deepEqual(resolveTransition(about, root), { mode: "converge", reverse: true });
    assert.equal(resolveTransition(root + "works", about).reverse, true);
  }
});


test("menu links use the existing optional-locale route IDs", () => {
  assert.deepEqual(navigationItems.map(({ href }) => navigationRoute(href)), [
    "/[[lang=locale]]",
    "/[[lang=locale]]/about",
    "/[[lang=locale]]/works",
    "/[[lang=locale]]/contact",
  ]);
});
