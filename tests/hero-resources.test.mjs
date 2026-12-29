import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { createTerrain } from "../src/lib/hero/model.ts";
import { createSky } from "../src/lib/hero/sky.ts";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "#lib/assets/liquid-ring.svg?raw") {
      const svg = readFileSync(new URL("../src/lib/assets/liquid-ring.svg", import.meta.url), "utf8");
      return { url: "data:text/javascript," + encodeURIComponent(`export default ${JSON.stringify(svg)}`), shortCircuit: true };
    }
    if (specifier === "$app/paths")
      return {
        url: "data:text/javascript,export const asset = file => '/' + file",
        shortCircuit: true,
      };
    return next(specifier, context);
  },
});
const { createPreload } = await import("../src/lib/bootstrap/preload.ts");
const { createLandscape } = await import("../src/lib/hero/landscape.ts");
hooks.deregister();

function imageBrowser(t) {
  globalThis.document = { baseURI: "https://portfolio.test/" };
  globalThis.Image = class { async decode() {} };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.Image;
  });
}

const settle = () => new Promise((resolve) => setImmediate(resolve));
function onDispose(t, resource) {
  const dispose = t.mock.fn();
  resource.addEventListener("dispose", dispose);
  return dispose.mock;
}

function modelSource(t) {
  const bitmap = { close: t.mock.fn() };
  const map = new T.Texture(bitmap);
  const material = new T.MeshStandardMaterial({ map, emissiveMap: map });
  const geometry = new T.BoxGeometry();
  geometry.setDrawRange(2, 12);
  const root = new T.Group();
  root.add(new T.Mesh(geometry, material), new T.Mesh(geometry, material));
  return { root, bitmap, map, material, geometry };
}

test("concurrent scenes share complete geometry and bitmap until the last owner releases", async (t) => {
  imageBrowser(t);
  const { root, bitmap, map, material, geometry } = modelSource(t);
  const cachedGeometry = onDispose(t, geometry);
  const cachedMap = onDispose(t, map);
  const cachedMaterial = onDispose(t, material);
  t.mock.method(GLTFLoader.prototype, "loadAsync", async () => ({ scene: root }));
  const hdr = new T.DataTexture(new Uint16Array(4), 1, 1);
  const cachedHDR = onDispose(t, hdr);
  t.mock.method(HDRLoader.prototype, "loadAsync", async () => hdr);
  const preload = createPreload();
  const a = preload.leaseHero(false);
  const b = preload.leaseHero(false);
  const [aRoot, bRoot] = await Promise.all([a.terrain, b.terrain, a.lighting(false)]);
  const first = createTerrain(aRoot, 4);
  const second = createTerrain(bRoot, 8);
  const one = first.root.children[0];
  const two = second.root.children[0];
  assert.notEqual(first.root, second.root);
  assert.equal(one.geometry, geometry);
  assert.equal(two.geometry, geometry);
  assert.deepEqual(one.geometry.drawRange, { start: 2, count: 12 });
  assert.equal(one.material, first.root.children[1].material);
  assert.notEqual(one.material, two.material);
  assert.notEqual(one.material.map, two.material.map);
  assert.equal(one.material.emissiveMap, map);
  assert.equal(two.material.emissiveMap, map);
  assert.equal(one.material.map.anisotropy, 4);
  assert.equal(two.material.map.anisotropy, 8);
  assert.equal(map.anisotropy, 1);
  assert.equal(one.material.map.source, two.material.map.source);
  const firstMap = onDispose(t, one.material.map);
  const secondMap = onDispose(t, two.material.map);
  preload.dispose();
  first.dispose();
  a.release();
  a.release();
  await settle();
  assert.equal(firstMap.callCount(), 1);
  for (const mock of [secondMap, cachedGeometry, cachedMap, bitmap.close.mock, cachedMaterial, cachedHDR])
    assert.equal(mock.callCount(), 0);
  second.dispose();
  b.release();
  preload.dispose();
  await settle();
  for (const mock of [secondMap, cachedGeometry, cachedMap, bitmap.close.mock, cachedMaterial, cachedHDR])
    assert.equal(mock.callCount(), 1);
});

test("layout retires sources that resolve after all consumers have left", async (t) => {
  imageBrowser(t);
  const glb = Promise.withResolvers();
  const lighting = Promise.withResolvers();
  const { root, bitmap, geometry } = modelSource(t);
  const cachedGeometry = onDispose(t, geometry);
  const hdr = new T.Texture();
  const cachedHDR = onDispose(t, hdr);
  t.mock.method(GLTFLoader.prototype, "loadAsync", () => glb.promise);
  t.mock.method(HDRLoader.prototype, "loadAsync", () => lighting.promise);
  const preload = createPreload();
  const first = preload.leaseHero(true);
  const requests = [first.terrain, first.skybox, first.lighting(true)];
  preload.dispose();
  first.release();
  await assert.rejects(first.lighting(false), /unavailable/);
  lighting.resolve(hdr);
  glb.resolve({ scene: root });
  await Promise.all(requests);
  await settle();
  for (const mock of [cachedGeometry, bitmap.close.mock, cachedHDR]) assert.equal(mock.callCount(), 1);
});

for (const wrapS of [T.ClampToEdgeWrapping, T.RepeatWrapping]) {
  test(`sky material replacement owns only changed resources (wrapS=${wrapS})`, (t) => {
    const { root, bitmap, map, material, geometry } = modelSource(t);
    map.wrapS = wrapS;
    const sourceMap = onDispose(t, map);
    const sourceMaterial = onDispose(t, material);
    const sourceGeometry = onDispose(t, geometry);
    const cloneMaterial = t.mock.method(material, "clone");
    const first = root.clone();
    const mesh = first.children[0];
    const sky = createSky(new T.Scene(), {}, false, async () => assert.fail("unexpected HDR"));
    sky.attach(first);
    const shader = onDispose(t, mesh.material);
    const panorama = mesh.material.uniforms.clouds.value;
    assert.equal(panorama.wrapS, T.RepeatWrapping);
    assert.equal(first.children[1].material.uniforms.clouds.value, panorama);
    assert.equal(panorama === map, wrapS === T.RepeatWrapping);
    assert.equal(map.wrapS, wrapS);
    assert.equal(cloneMaterial.mock.callCount(), 0);
    const ownedPanorama = panorama === map ? undefined : onDispose(t, panorama);
    sky.dispose();
    sky.dispose();
    assert.equal(shader.callCount(), 1);
    if (ownedPanorama) assert.equal(ownedPanorama.callCount(), 1);
    for (const mock of [sourceMap, sourceMaterial, sourceGeometry, bitmap.close.mock]) assert.equal(mock.callCount(), 0);
  });
}

test("renderer reinitialization keeps sources cached and disposes each terrain instance", async (t) => {
  imageBrowser(t);
  const { root, bitmap, map, material, geometry } = modelSource(t);
  const load = t.mock.method(GLTFLoader.prototype, "loadAsync", async () => ({ scene: root }));
  const preload = createPreload();
  for (let i = 0; i < 2; i++) {
    const hero = preload.leaseHero(false);
    const terrain = createTerrain(await hero.terrain, 1);
    const mesh = terrain.root.children[0];
    const disposed = onDispose(t, mesh.material);
    assert.equal(mesh.geometry, geometry);
    assert.equal(mesh.material.map, map);
    assert.notEqual(mesh.material, material);
    terrain.dispose();
    hero.release();
    assert.equal(disposed.callCount(), 1);
    assert.equal(bitmap.close.mock.callCount(), 0);
  }
  assert.equal(load.mock.callCount(), 2);
  preload.dispose();
  await settle();
  assert.equal(bitmap.close.mock.callCount(), 1);
});

test("PMREM retries failures, follows latest theme, and does not own decoded HDRs", async (t) => {
  const dawn = new T.DataTexture(new Uint16Array(4), 1, 1);
  const moon = new T.DataTexture(new Uint16Array(4), 1, 1);
  const dawnLoad = Promise.withResolvers();
  const moonLoad = Promise.withResolvers();
  const oldMoonLoad = Promise.withResolvers();
  const dawnSource = onDispose(t, dawn);
  const moonSource = onDispose(t, moon);
  const targets = [];
  const inputs = [];
  t.mock.method(console, "warn", () => {});
  t.mock.method(T.PMREMGenerator.prototype, "fromEquirectangular", function (input) {
    assert.ok(input !== dawn && input !== moon);
    inputs.push(onDispose(t, input));
    const target = new T.WebGLCubeRenderTarget(16);
    targets.push({ source: input.source, target, disposed: onDispose(t, target) });
    return target;
  });
  const load = t.mock.fn((dark) => dark ? moonLoad.promise : dawnLoad.promise);
  const scene = new T.Scene();
  const sky = createSky(scene, {}, false, load);
  const initial = sky.prepare();
  const night = sky.select(true);
  const day = sky.select(false);
  assert.equal(load.mock.callCount(), 2);
  moonLoad.reject(Error("moon unavailable"));
  dawnLoad.resolve(dawn);
  await Promise.all([initial, night, day]);
  assert.equal(scene.environment, targets[0].target.texture);
  load.mock.mockImplementation((dark) => dark ? oldMoonLoad.promise : dawnLoad.promise);
  const stale = sky.select(true);
  await sky.select(false);
  oldMoonLoad.resolve(moon);
  await stale;
  assert.equal(load.mock.callCount(), 3);
  assert.equal(scene.environment, targets[0].target.texture);
  assert.equal(targets[1].source, moon.source);
  await sky.select(true);
  assert.equal(scene.environment, targets[1].target.texture);
  assert.ok(inputs.every((mock) => mock.callCount() === 1));
  const material = new T.MeshStandardMaterial();
  sky.bind(material, 10);
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.dawnLight.value, targets[0].target.texture);
  assert.equal(shader.uniforms.moonLight.value, targets[1].target.texture);
  sky.dispose();
  sky.dispose();
  await settle();
  assert.equal(scene.environment, null);
  assert.equal(shader.uniforms.dawnLight.value, null);
  assert.equal(shader.uniforms.moonLight.value, null);
  assert.ok(targets.every(({ disposed }) => disposed.callCount() === 1));
  assert.equal(dawnSource.callCount(), 0);
  assert.equal(moonSource.callCount(), 0);
});

test("disposed sky does not generate PMREM when HDR arrives late", async (t) => {
  const late = Promise.withResolvers();
  const generate = t.mock.method(T.PMREMGenerator.prototype, "fromEquirectangular", () => assert.fail("late PMREM"));
  const scene = new T.Scene();
  const sky = createSky(scene, {}, false, () => late.promise);
  const preparing = sky.prepare();
  sky.dispose();
  late.resolve(new T.Texture());
  await preparing;
  assert.equal(generate.mock.callCount(), 0);
  assert.equal(scene.environment, null);
});

test("a failed PMREM conversion retries per renderer without reloading HDR", async (t) => {
  imageBrowser(t);
  const hdr = new T.Texture();
  const sourceDispose = onDispose(t, hdr);
  const fetchHDR = t.mock.method(HDRLoader.prototype, "loadAsync", async (url) =>
    url.includes("dawn") ? hdr : new T.Texture());
  const warning = t.mock.method(console, "warn", () => {});
  const inputs = [];
  t.mock.method(T.PMREMGenerator.prototype, "fromEquirectangular", (input) => {
    inputs.push(onDispose(t, input));
    if (inputs.length === 1) throw Error("PMREM failed");
    return new T.WebGLCubeRenderTarget(16);
  });
  const preload = createPreload();
  t.mock.method(GLTFLoader.prototype, "loadAsync", async () => ({ scene: new T.Group() }));
  const resources = preload.leaseHero(false);
  const scenes = [new T.Scene(), new T.Scene()];
  const [a, b] = scenes.map((scene) => createSky(scene, {}, false, resources.lighting));
  await a.select(false);
  assert.equal(scenes[0].environment, null);
  await Promise.all([a.select(false), b.select(false)]);
  assert.ok(scenes.every((scene) => scene.environment));
  assert.notEqual(scenes[0].environment, scenes[1].environment);
  assert.equal(fetchHDR.mock.callCount(), 2);
  assert.equal(warning.mock.callCount(), 1);
  assert.ok(inputs.every((mock) => mock.callCount() === 1));
  a.dispose();
  b.dispose();
  await settle();
  assert.equal(sourceDispose.callCount(), 0);
  resources.release();
  preload.dispose();
  await settle();
  assert.equal(sourceDispose.callCount(), 1);
});


test("first Hero frame waits for preparation, and a new landscape retries failed terrain", async (t) => {
  const globals = {
    document: { baseURI: "https://portfolio.test/", documentElement: { dataset: {} },
      createElement: () => ({ getContext: () => ({ fill() {} }) }), },
    Path2D: class {},
    window: { addEventListener() {}, removeEventListener() {} },
    matchMedia: () => ({ matches: true }),
    getComputedStyle: () => ({ getPropertyValue: () => "#000" }),
    MutationObserver: class { observe() {} disconnect() {} },
  };
  Object.assign(globalThis, globals);
  t.after(() => { for (const key of Object.keys(globals)) delete globalThis[key]; });
  t.mock.method(console, "warn", () => {});
  const surface = Promise.withResolvers();
  globalThis.Image = class { decode() { return surface.promise; } };
  t.after(() => { delete globalThis.Image; });
  t.mock.method(HDRLoader.prototype, "loadAsync", async () => { throw Error("no HDR"); });
  const { root } = modelSource(t);
  let terrainAttempts = 0;
  t.mock.method(GLTFLoader.prototype, "loadAsync", async (url) => {
    if (url.endsWith("skybox.glb")) return { scene: root };
    if (++terrainAttempts === 1) throw Error("terrain");
    return { scene: root };
  });
  const preload = createPreload();
  const renderer = { domElement: { width: 800 }, capabilities: { maxTextureSize: 8192, getMaxAnisotropy: () => 8 }, render: t.mock.fn() };
  const create = () => createLandscape(renderer, { clientWidth: 800, clientHeight: 600 }, preload, () => {}, () => false);
  const first = create();
  assert.equal(first.draw(0, 16, {}), "waiting");
  assert.equal(renderer.render.mock.callCount(), 0);
  await settle();
  assert.throws(() => first.draw(0, 16, {}), /Terrain could not be loaded/);
  first.dispose();

  const retry = create();
  await settle();
  assert.equal(retry.draw(0, 16, {}), "waiting");
  surface.reject(Error("no ring surface"));
  await settle();
  assert.equal(retry.draw(0, 16, {}), "idle");
  assert.equal(terrainAttempts, 2);
  retry.dispose();
  preload.dispose();
});
