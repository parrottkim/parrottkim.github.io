import { existsSync } from "node:fs";
import { messages } from "../src/lib/locale.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { Group, Texture } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "$app/paths")
      return {
        url: "data:text/javascript,export const asset = file => '/portfolio/' + file",
        shortCircuit: true,
      };
    return next(specifier, context);
  },
});
const { createPreload } = await import("../src/lib/bootstrap/preload.ts");
const { assets } = await import("../src/lib/bootstrap/assets.ts");
hooks.deregister();

function browser(t, fonts = Promise.resolve()) {
  globalThis.document = {
    baseURI: "https://portfolio.test/ko/",
    images: [],
    fonts: { ready: fonts },
  };
  globalThis.Image = class {
    async decode() {}
  };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.Image;
  });
}

const interests = messages.ko.pages.about.interests.items;
const interestURLs = interests.map(({ image }) => `/portfolio/${image}`);

test("localized interest images exist and are unique within each list", () => {
  for (const { pages } of Object.values(messages)) {
    const images = pages.about.interests.items.map(({ image }) => image);
    assert.equal(new Set(images).size, images.length);
    for (const image of images) {
      assert.ok(existsSync(new URL(`../static/${image}`, import.meta.url)), image);
    }
  }
});

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("layout disposal suppresses late progress", async (t) => {
  const fonts = Promise.withResolvers();
  browser(t, fonts.promise);
  const preload = createPreload();
  const ready = preload.preparePage(interests, () => assert.fail("late progress"));
  preload.dispose();
  fonts.resolve();
  await ready;
  await assert.rejects(preload.decodeImage("/photo.jpg"), /disposed/);
  assert.throws(() => preload.leaseHero(false), /disposed/);
});

test("image requests are shared and failures can be retried", async (t) => {
  browser(t);
  const preload = createPreload();
  const image = { loading: "lazy", decode: t.mock.fn(async () => {}) };
  const first = preload.decodeImage("/photo.jpg", image);
  assert.equal(first, preload.decodeImage("https://portfolio.test/photo.jpg", image));
  assert.equal(await first, image);
  assert.equal(image.loading, "eager");
  assert.equal(image.decode.mock.callCount(), 1);
  await assert.rejects(
    preload.decodeImage("/retry.jpg", {
      decode: async () => {
        throw Error("broken image");
      },
    }),
  );
  assert.equal(await preload.decodeImage("/retry.jpg", image), image);
  preload.dispose();
});

test("startup decodes every interest once when no photos are in the document", async (t) => {
  browser(t);
  const decode = t.mock.fn(async () => {});
  globalThis.Image = class { decode = decode; };
  const preload = createPreload();
  const ready = preload.preparePage(interests, () => {});
  await Promise.all(interestURLs.map((url) => preload.decodeImage(url)));
  assert.deepEqual(decode.mock.calls.map(({ this: image }) => new URL(image.src).pathname),
    interestURLs);
  await ready;
  preload.dispose();
});

test("HTML fallback waits for fonts and eagerly decodes interests, reusing the document photo", async (t) => {
  const fonts = Promise.withResolvers();
  browser(t, fonts.promise);
  const preload = createPreload();
  const photo = {
    src: interestURLs[0],
    loading: "lazy",
    hasAttribute: () => false,
    decode: t.mock.fn(async () => {}),
  };
  const broken = { src: "/broken.png", decode: t.mock.fn(async () => { throw Error("broken"); }) };
  const lazy = { src: "/lazy.png", loading: "lazy", hasAttribute: () => false, decode: t.mock.fn() };
  const warning = t.mock.method(console, "warn", () => {});
  const decode = t.mock.fn(async () => {});
  globalThis.Image = class { decode = decode; };
  t.mock.method(GLTFLoader.prototype, "loadAsync", () => assert.fail("GLB without Hero"));
  t.mock.method(HDRLoader.prototype, "loadAsync", () => assert.fail("HDR without Hero"));
  document.images.push(photo, broken, lazy);
  const progress = [];
  const ready = preload.preparePage(interests, (value) => progress.push(value));
  await settle();
  assert.deepEqual(progress, [20, 40, 60, 80]);
  assert.equal(await preload.decodeImage(photo.src), photo);
  assert.equal(photo.decode.mock.callCount(), 1);
  assert.deepEqual(decode.mock.calls.map(({ this: image }) => new URL(image.src).pathname),
    interestURLs.slice(1));
  for (const url of interestURLs.slice(1)) await preload.decodeImage(url);
  assert.equal(decode.mock.callCount(), 2);
  assert.equal(lazy.decode.mock.callCount(), 0);
  assert.equal(warning.mock.callCount(), 1);
  fonts.resolve();
  await ready;
  assert.deepEqual(progress, [20, 40, 60, 80, 100]);
  preload.dispose();
});

for (const compact of [false, true]) {
  test(`Hero requests one terrain variant and deduplicates parsed sources (compact=${compact})`, async (t) => {
    browser(t);
    const preload = createPreload();
    const modelLoader = t.mock.method(GLTFLoader.prototype, "loadAsync", async () => ({ scene: new Group() }));
    const hdrLoader = t.mock.method(HDRLoader.prototype, "loadAsync", async () => new Texture());
    const image = t.mock.fn(async () => {});
    globalThis.Image = class { decode = image; };
    const first = preload.leaseHero(compact);
    const second = preload.leaseHero(compact);
    await settle();
    assert.deepEqual([modelLoader, hdrLoader, image].map(({ mock }) => mock.callCount()), [2, 2, 1]);
    assert.equal(second.terrain, first.terrain);
    assert.equal(second.skybox, first.skybox);
    assert.equal(second.surface, first.surface);
    assert.equal(first.lighting(true), second.lighting(true));
    await Promise.all([first.terrain, first.skybox, first.surface, first.lighting(true)]);
    assert.deepEqual(modelLoader.mock.calls.map((call) => call.arguments[0]), [
      `/portfolio/${compact ? assets.compactTerrain : assets.terrain}`,
      `/portfolio/${assets.skybox}`,
    ]);
    assert.equal(hdrLoader.mock.callCount(), 2);
    first.release();
    second.release();
    preload.dispose();
  });
}

test("cached page resources settle without being decoded again", async (t) => {
  browser(t);
  const preload = createPreload();
  const decode = t.mock.fn(async () => {});
  globalThis.Image = class { decode = decode; };
  await Promise.all(interestURLs.map((url) => preload.decodeImage(url)));
  const progress = [];
  await preload.preparePage(interests, (value) => progress.push(value));
  assert.deepEqual(progress, [25, 50, 75, 100]);
  assert.equal(decode.mock.callCount(), 3);
  preload.dispose();
});

test("failed GLB and HDR loads are evicted while successful requests survive", async (t) => {
  browser(t);
  const preload = createPreload();
  let terrainAttempts = 0, lightingAttempts = 0, skyboxAttempts = 0;
  t.mock.method(GLTFLoader.prototype, "loadAsync", async (url) => {
    if (url.endsWith("skybox.glb")) skyboxAttempts++;
    else if (++terrainAttempts === 1) throw Error("terrain");
    return { scene: new Group() };
  });
  t.mock.method(HDRLoader.prototype, "loadAsync", async () => {
    if (++lightingAttempts === 1) throw Error("lighting");
    return new Texture();
  });
  const first = preload.leaseHero(false);
  await Promise.all([
    assert.rejects(first.terrain, /terrain/),
    assert.rejects(first.lighting(false), /lighting/),
    first.skybox,
    first.surface,
  ]);
  first.release();
  const second = preload.leaseHero(false);
  await Promise.all([second.terrain, second.skybox, second.surface, second.lighting(false)]);
  assert.deepEqual([terrainAttempts, lightingAttempts, skyboxAttempts], [2, 3, 1]);
  second.release();
  preload.dispose();
});


test("synchronous HDR failures are observed and can retry on the same lease", async (t) => {
  browser(t);
  const preload = createPreload();
  t.mock.method(GLTFLoader.prototype, "loadAsync", async () => ({ scene: new Group() }));
  const load = t.mock.method(HDRLoader.prototype, "loadAsync", () => {
    throw Error("HDR setup failed");
  });
  const lease = preload.leaseHero(false);
  await assert.rejects(lease.lighting(false), /HDR setup failed/);
  load.mock.mockImplementation(async () => new Texture());
  await lease.lighting(false);
  assert.equal(load.mock.callCount(), 3);
  lease.release();
  preload.dispose();
});
