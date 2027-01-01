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
      const svg = readFileSync(
        new URL("../src/lib/assets/liquid-ring.svg", import.meta.url),
        "utf8",
      );
      return {
        url: "data:text/javascript," + encodeURIComponent(`export default ${JSON.stringify(svg)}`),
        shortCircuit: true,
      };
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
const { createRing, ringPose } = await import("../src/lib/hero/ring.ts");
hooks.deregister();

test("ring makes a single upright turn and settles facing forward", () => {
  const pose = (ms) => ringPose(ms, 0.2);
  assert.equal(pose(0).zoom, 0.2);
  assert.equal(pose(0).glass, 0);
  assert.ok(pose(310).glass > 0 && pose(310).glass < 1);
  assert.equal(pose(880).glass, 1);
  for (let ms = 10; ms <= 2200; ms += 10) {
    const { yaw, zoom } = pose(ms);
    assert.ok(ms <= 380 ? yaw === 0 : yaw > pose(ms - 10).yaw);
    assert.ok(ms <= 1660 ? zoom > pose(ms - 10).zoom : zoom < pose(ms - 10).zoom);
  }
  assert.equal(pose(1290).yaw, Math.PI);
  assert.equal(pose(2200).yaw, 2 * Math.PI);
  assert.equal(pose(1660).zoom, 1.03);
  assert.equal(pose(2200).zoom, 1);
  assert.deepEqual(pose(2200), pose(2400));
});

test("ring has open center, rounded walls, depth and one framebuffer throughout intro", async (t) => {
  const ring = createRing(() => {}, Promise.resolve({}));
  assert.equal(ring.ready, false);
  await settle();
  assert.equal(ring.ready, true);
  const logo = { left: 162.37, top: 181.11, width: 44.25, height: 44.125 };
  const canvas = {
    getBoundingClientRect: () => ({ left: -20, bottom: 430, width: 440, height: 460 }),
  };
  const sides = 96;
  let backdrop, ringCamera, perspective, inverse;
  assert.equal(ring.introProgress, undefined);
  const viewport = {
    getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 400, width: 400, height: 400 }),
  };
  let mesh;
  const frames = new Set();
  const distances = [];
  const renderer = {
    autoClear: true,
    getDrawingBufferSize: (size) => size.set(880, 897),
    copyFramebufferToTexture: (frame) => frames.add(frame),
    clearDepth: t.mock.fn(),
    render(scene, camera) {
      assert.equal(this.autoClear, false);
      assert.equal(this.clearDepth.mock.callCount(), distances.length + 1);
      assert.ok(camera.isPerspectiveCamera);
      ringCamera = camera;
      distances.push(camera.position.z);
      [mesh, backdrop] = scene.children;
      assert.ok(frames.size);
      assert.ok(backdrop.renderOrder < mesh.renderOrder);
      assert.equal(backdrop.material.uniforms.tint.value, ring.background);
      const u = mesh.material.uniforms;
      if (distances.length === 1) {
        assert.equal(u.glassAmount.value, 0);
        assert.equal(u.ink.value, ring.ink);
        camera.updateMatrixWorld();
        for (const z of [-0.24, 0, 0.24]) {
          for (const sign of [-1, 1]) {
            const point = new T.Vector3(sign, sign, z).project(camera);
            const x = (point.x * u.scale.value.x + u.center.value.x + 1) * 220 - 20;
            const y = 430 - (point.y * u.scale.value.y + u.center.value.y + 1) * 230;
            assert.ok(Math.abs(x - logo.left - ((1 + sign) * logo.width) / 2) < 1e-9);
            assert.ok(Math.abs(y - logo.top - ((1 - sign) * logo.height) / 2) < 1e-9);
          }
        }
      }
    },
  };
  for (const time of [0, 155, 310, 1100, 1660, 2200]) {
    assert.ok(ring.render(viewport, canvas, renderer, new T.Vector2(), 0, logo, time));
    assert.equal(mesh.rotation.x, 0);
    assert.equal(mesh.rotation.z, 0);
    assert.equal(mesh.rotation.y, time === 2200 ? 0 : ringPose(time, 0.2).yaw);
    if (time === 1100) {
      perspective = ringCamera.projectionMatrix;
      inverse = ringCamera.projectionMatrixInverse;
      assert.equal(perspective.elements[11], -1);
    }
    if (time === 0 || time === 2200) {
      ringCamera.updateMatrixWorld();
      const zoom =
        time === 0 ? (logo.width * 2) / mesh.material.uniforms.captureSize.value : 3.5 / 3.75;
      assert.equal(ringCamera.projectionMatrix.elements[11], 0);
      const position = mesh.geometry.attributes.position;
      const projected = Array.from({ length: position.count }, (_, j) => {
        const p = new T.Vector3().fromBufferAttribute(position, j).project(ringCamera);
        return Math.hypot(p.x, p.y) / zoom;
      });
      assert.ok(Math.abs(Math.min(...projected) - 0.315) < 0.005);
      assert.ok(Math.abs(Math.max(...projected) - 0.877) < 0.005);
    }
    assert.equal(backdrop.visible, time < 310);
    assert.equal(ring.introProgress, time < 310 ? time / 310 : undefined);
    assert.equal(backdrop.material.uniforms.opacity.value, time === 0 ? 1 : time === 155 ? 0.5 : 0);
    assert.equal(renderer.autoClear, true);
  }
  assert.ok(
    distances[0] > distances[3] && distances[3] > distances[5] && distances[5] > distances[4],
  );
  const update = t.mock.method(ringCamera, "updateProjectionMatrix");
  const invert = t.mock.method(inverse, "invert");
  const draw = (rect, target = canvas, device = renderer) =>
    ring.render(viewport, target, device, new T.Vector2(), 0, rect, 155);
  draw(logo);
  assert.equal(ring.introProgress, 0.5);
  assert.equal(draw(logo, { getBoundingClientRect: () => ({ width: 0 }) }), false);
  assert.equal(backdrop.visible, false);
  assert.equal(ring.introProgress, undefined);
  assert.equal(ringCamera.projectionMatrix, perspective);
  assert.equal(ringCamera.projectionMatrixInverse, inverse);
  draw(logo);
  draw(undefined);
  draw(undefined);
  assert.equal(ring.introProgress, undefined);
  assert.equal(update.mock.callCount(), 0);
  assert.equal(invert.mock.callCount(), 0);
  const point = new T.Vector3(0.21, -0.37, -ringCamera.position.z + 0.09);
  const ndc = point.clone().applyMatrix4(perspective);
  const u = mesh.material.uniforms;
  for (const [axis, pixels] of [
    ["x", 880],
    ["y", 897],
  ]) {
    const pixel = ((1 + u.center.value[axis] + ndc[axis] * u.scale.value[axis]) * pixels) / 2;
    const lens = (pixel - u.captureOrigin.value[axis]) / u.captureSize.value;
    assert.ok(Math.abs(lens - (0.5 + (0.5 * 3.5 * point[axis]) / -point.z)) < 1e-12);
  }
  assert.throws(
    () =>
      draw(logo, canvas, {
        ...renderer,
        render() {
          throw Error("draw failed");
        },
      }),
    /draw failed/,
  );
  assert.equal(ring.introProgress, undefined);
  assert.equal(frames.size, 1);
  assert.ok(mesh.material.depthTest && mesh.material.depthWrite);
  const ray = (x) =>
    new T.Raycaster(new T.Vector3(x, 0, 2), new T.Vector3(0, 0, -1)).intersectObject(mesh);
  assert.equal(ray(0.3).length, 0);
  assert.ok(ray(0.34).length && ray(0.85).length);
  assert.equal(ray(0.88).length, 0);
  const { geometry, material } = mesh;
  // Measure the finished shape independently of the vertex attributes.
  // Both the wide lobes and the narrower diagonals have round profiles.
  const hit = (origin, direction) =>
    new T.Raycaster(origin, direction).intersectObject(mesh)[0].point;
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const radial = new T.Vector3(Math.cos(angle), Math.sin(angle), 0);
    const outer = hit(radial.clone().multiplyScalar(2), radial.clone().negate()).length();
    const inner = hit(new T.Vector3(), radial).length();
    const radius = (outer - inner) / 2;
    assert.ok(radius > 0.2 && radius < 0.29);
    for (const fraction of [-0.5, 0, 0.5]) {
      const at = radial.clone().multiplyScalar(inner + radius * (1 + fraction));
      const top = hit(at.setZ(1), new T.Vector3(0, 0, -1));
      const expected = radius * Math.sqrt(1 - fraction * fraction);
      assert.ok(Math.abs(top.z - expected) < 0.003);
    }
  }
  const { position, normal, sectionData } = geometry.attributes;
  const vertex = (i) => new T.Vector3().fromBufferAttribute(position, i);
  const pieceSize = position.count / 4;
  const edges = new Set();
  const indices = geometry.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3);
    const face = T.Triangle.getNormal(vertex(a), vertex(b), vertex(c), new T.Vector3());
    const piece = Math.floor(a / pieceSize);
    assert.equal(Math.floor(b / pieceSize), piece);
    assert.equal(Math.floor(c / pieceSize), piece);
    const cap = [a, b, c].every(
      (v) => geometry.attributes.uv.getX(v) === geometry.attributes.uv.getX(a),
    );
    assert.ok(face.lengthSq() > 0.99);
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      if (!cap) assert.ok(face.dot(new T.Vector3().fromBufferAttribute(normal, u)) > 0.9);
      assert.ok(!edges.has(`${u}:${v}`));
      edges.add(`${u}:${v}`);
    }
  }
  for (const edge of edges) assert.ok(edges.has(edge.split(":").reverse().join(":")));

  // Reference pixels along the top piece, from the outer lip to the tucked tip.
  const seam = [
    [0, 795, 229],
    [12, 736, 213],
    [18, 668, 203],
    [24, 560, 213],
    [30, 478, 261],
    [36, 415, 322],
    [48, 379, 392],
  ];
  const skinSize = 65 * sides;
  const cutSize = (pieceSize - skinSize) / 2;
  assert.ok(Number.isInteger(cutSize) && cutSize > 0);
  for (let arm = 0; arm < 4; arm++) {
    const start = arm * pieceSize;
    const next = ((arm + 1) % 4) * pieceSize;
    const end = start + skinSize - sides;
    for (let j = 0; j < sides; j++) {
      assert.ok(vertex(end + j).distanceTo(vertex(next + j)) < 1e-6);
      const a = new T.Vector3().fromBufferAttribute(normal, end + j);
      const b = new T.Vector3().fromBufferAttribute(normal, next + j);
      assert.ok(a.distanceTo(b) < 1e-6);
      const s = new T.Vector4().fromBufferAttribute(sectionData, end + j);
      const t = new T.Vector4().fromBufferAttribute(sectionData, next + j);
      assert.ok(s.sub(t).length() < 1e-6);
    }
    // The recess and the neighboring tongue coincide all the way through.
    for (let j = 0; j < cutSize; j++) {
      const a = start + skinSize + cutSize + j;
      const b = next + skinSize + j;
      assert.ok(vertex(a).distanceTo(vertex(b)) < 1e-6);
      const na = new T.Vector3().fromBufferAttribute(normal, a);
      const nb = new T.Vector3().fromBufferAttribute(normal, b);
      assert.ok(na.dot(nb) < -0.999);
    }
    // In the midplane the contact sits inside both lips of the cut.
    const recess = vertex(start + skinSize + Math.floor(cutSize / 2));
    assert.ok(Math.abs(recess.z) < 1e-6);
    for (const j of [sides / 4, (3 * sides) / 4]) {
      const lip = vertex(start + j);
      assert.ok(recess.length() + 0.015 < Math.hypot(lip.x, lip.y));
      // Each piece extends 18 degrees beneath its neighbor, on both sides.
      const turn = Math.atan2(
        lip.x * recess.y - lip.y * recess.x,
        lip.x * recess.x + lip.y * recess.y,
      );
      assert.ok(Math.abs(turn - Math.PI / 10) < 1e-6);
    }
    for (const [j, x, y] of seam) {
      const v = vertex(start + j).applyAxisAngle(new T.Vector3(0, 0, 1), (-arm * Math.PI) / 2);
      assert.ok(Math.hypot(v.x * 512 + 512 - x, 512 - v.y * 512 - y) < 7);
    }
    for (let row = start; row <= end; row += sides) {
      for (let j = 1; j < sides / 2; j++) {
        const a = vertex(row + j),
          b = vertex(row + sides - j);
        assert.ok(a.z > 0 && b.z < 0);
        const radius = sectionData.getX(row + j);
        assert.ok(Math.abs(a.z - radius * Math.sin((2 * Math.PI * j) / sides)) < 1e-6);
        assert.ok(a.distanceTo(b.setZ(-b.z)) < 1e-6);
      }
    }
  }
  const disposals = [
    geometry,
    material,
    backdrop.geometry,
    backdrop.material,
    material.uniforms.surface.value,
    ...frames,
  ].map((resource) => onDispose(t, resource));
  ring.dispose();
  for (const dispose of disposals) assert.equal(dispose.callCount(), 1);
});

function imageBrowser(t) {
  globalThis.document = { baseURI: "https://portfolio.test/" };
  globalThis.Image = class {
    async decode() {}
  };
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
  for (const mock of [
    secondMap,
    cachedGeometry,
    cachedMap,
    bitmap.close.mock,
    cachedMaterial,
    cachedHDR,
  ])
    assert.equal(mock.callCount(), 0);
  second.dispose();
  b.release();
  preload.dispose();
  await settle();
  for (const mock of [
    secondMap,
    cachedGeometry,
    cachedMap,
    bitmap.close.mock,
    cachedMaterial,
    cachedHDR,
  ])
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
  for (const mock of [cachedGeometry, bitmap.close.mock, cachedHDR])
    assert.equal(mock.callCount(), 1);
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
    for (const mock of [sourceMap, sourceMaterial, sourceGeometry, bitmap.close.mock])
      assert.equal(mock.callCount(), 0);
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
  const load = t.mock.fn((dark) => (dark ? moonLoad.promise : dawnLoad.promise));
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
  load.mock.mockImplementation((dark) => (dark ? oldMoonLoad.promise : dawnLoad.promise));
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
  const generate = t.mock.method(T.PMREMGenerator.prototype, "fromEquirectangular", () =>
    assert.fail("late PMREM"),
  );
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
    url.includes("dawn") ? hdr : new T.Texture(),
  );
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
    document: {
      baseURI: "https://portfolio.test/",
      documentElement: { dataset: {} },
      createElement: () => ({ getContext: () => ({ fill() {} }) }),
    },
    Path2D: class {},
    window: { addEventListener() {}, removeEventListener() {} },
    matchMedia: () => ({ matches: true }),
    getComputedStyle: () => ({ getPropertyValue: () => "#000" }),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  Object.assign(globalThis, globals);
  t.after(() => {
    for (const key of Object.keys(globals)) delete globalThis[key];
  });
  t.mock.method(console, "warn", () => {});
  const surface = Promise.withResolvers();
  globalThis.Image = class {
    decode() {
      return surface.promise;
    }
  };
  t.after(() => {
    delete globalThis.Image;
  });
  t.mock.method(HDRLoader.prototype, "loadAsync", async () => {
    throw Error("no HDR");
  });
  const { root } = modelSource(t);
  let terrainAttempts = 0;
  t.mock.method(GLTFLoader.prototype, "loadAsync", async (url) => {
    if (url.endsWith("skybox.glb")) return { scene: root };
    if (++terrainAttempts === 1) throw Error("terrain");
    return { scene: root };
  });
  const preload = createPreload();
  const renderer = {
    domElement: { width: 800 },
    capabilities: { maxTextureSize: 8192, getMaxAnisotropy: () => 8 },
    render: t.mock.fn(),
  };
  const create = () =>
    createLandscape(
      renderer,
      { clientWidth: 800, clientHeight: 600 },
      preload,
      () => {},
      () => false,
    );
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
