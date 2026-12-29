import assert from "node:assert/strict";
import test from "node:test";
import { surfaceGL, surfaceGPU } from "../src/lib/effects/renderer/materials/surface.ts";
import { webgpu } from "../src/lib/effects/renderer/backends/webgpu.ts";
import { surfaceParams } from "../src/lib/effects/renderer/materials/params.ts";

for (const theme of ["light", "dark"]) {
  test(`scene and persistent lenses share ${theme} tint and viewport coordinates`, (t) => {
    const element = (width, height) => ({
      getBoundingClientRect: () => ({ left: 12, top: 20, width, height }),
    });
    const root = {
      dataset: { theme },
      querySelectorAll(selector) {
        if (selector === ".liquid-button") return [element(48, 48)];
        assert.deepEqual(selector.split(",").sort(), [
          ".liquid-header",
          ".liquid-navigation",
          "[data-liquid-gl]",
        ]);
        return [
          element(0, 12),
          element(12, 0),
          element(48, 48),
          element(48, 48),
          element(240, 48),
          { getBoundingClientRect: () => assert.fail("Read beyond three visible rectangles") },
        ];
      },
    };
    globalThis.document = { documentElement: root };
    globalThis.getComputedStyle = () => ({
      getPropertyValue: (key) => ({
        "--background": "#ff8000",
        "--border": "#00ff80",
        "--muted": "#8000ff",
      })[key],
    });
    t.after(() => {
      delete globalThis.document;
      delete globalThis.getComputedStyle;
    });
    const size = { width: 402, height: 1073, dpr: 3, extra: 189 };
    const params = (pass) => surfaceParams(root, size, pass);
    const scrolled = surfaceParams(root, size, "grid", 0.5, 120);
    assert.equal(scrolled[15], Math.fround(240 / size.height));
    assert.equal(scrolled[19], Math.fround(0.24));
    const controls = params("controls");
    assert.equal(controls.byteLength, 128);
    const half = 128 / 255;
    const tint = (theme === "dark" ? 48 : 248) / 255;
    const opacity = theme === "dark" ? 0.28 : 0.2;
    assert.deepEqual(controls.slice(0, 20), new Float32Array([
      402, 1073, 0, 1,
      1, half, 0, 0,
      0, 1, half, 0,
      half, 0, 1, 0,
      tint, tint, tint, opacity,
    ]));
    assert.deepEqual(
      [...controls.slice(20)],
      [36, 233, 24, 24, 36, 233, 24, 24, 132, 233, 120, 24],
    );
    assert.equal(controls[19], Math.fround(theme === "dark" ? 0.28 : 0.2));
    for (const pass of ["grid", "landscape"]) {
      const scene = params(pass);
      assert.deepEqual([...scene.slice(2, 4)], [Number(pass === "landscape"), 0]);
      assert.deepEqual(scene.slice(4, 24), controls.slice(4, 24));
      assert.ok(scene.slice(24).every((value) => value === 0));
    }
  });
}

import { MaterialTheme } from "../src/lib/effects/renderer/materials/theme.ts";

test("glass and page colour reverse together, follow the sky and respect reduced motion", (t) => {
  const styles = new Map();
  const root = {
    dataset: { theme: "light" },
    style: {
      setProperty: (key, value) => styles.set(key, value),
      removeProperty: (key) => styles.delete(key),
    },
  };
  globalThis.document = { documentElement: root };
  globalThis.getComputedStyle = () => ({
    getPropertyValue: (key) =>
      styles.get(key) ?? (root.dataset.theme === "light" ? "#fff" : "#000"),
  });
  t.after(() => {
    delete globalThis.document;
    delete globalThis.getComputedStyle;
  });

  const theme = new MaterialTheme();
  root.dataset.theme = "dark";
  theme.advance(210, false);
  assert.equal(theme.night, 0.5);
  assert.equal(styles.get("--background"), "#808080");
  const label = styles.get("--glass-button-label");
  assert.notEqual(label, "#ffffff");
  assert.notEqual(label, "#000000");
  assert.equal(label, styles.get("--glass-header-label"));
  assert.ok(Number(styles.get("--glass-icon")) > 0 && Number(styles.get("--glass-icon")) < 1);
  root.dataset.theme = "light";
  theme.advance(0, false);
  assert.equal(styles.get("--glass-button-label"), label);
  assert.equal(theme.night, 0.5);
  assert.equal(styles.get("--background"), "#808080");
  theme.advance(420, false);
  assert.equal(theme.night, 0);
  assert.equal(styles.size, 0);

  root.dataset.theme = "dark";
  theme.advance(500, false, 0.25);
  assert.equal(theme.night, 0.25);
  theme.advance(16, true, 0.26);
  assert.equal(theme.night, 1);
  assert.equal(styles.size, 0);
});


test("surface shaders share the eight vec4 rows and three rectangle slots", () => {
  assert.match(surfaceGL, /uniform vec4 p\[8\]/);
  assert.match(surfaceGPU, /var<uniform> p: array<vec4f,8>/);
  for (const shader of [surfaceGL, surfaceGPU]) {
    assert.match(shader, /i(: i32)? = 5;i<8;i\+\+/);
    assert.match(shader, /p\[i\]\.z>0\.\)\{color=lens\(pos,p\[i\],color\)/);
  }
  assert.match(surfaceGPU, /vec2f\(p\[1\]\.w,p\[2\]\.w\)/);
});

test("device loss rejects pending WebGPU initialization without configuring the canvas", async (t) => {
  const loss = Promise.withResolvers();
  const compiling = Promise.withResolvers();
  let destroyed = 0;
  const device = {
    lost: loss.promise,
    createShaderModule: () => ({
      getCompilationInfo() {
        compiling.resolve();
        return new Promise(() => {});
      },
    }),
    destroy: () => destroyed++,
  };
  Object.defineProperty(navigator, "gpu", { configurable: true, value: {
    requestAdapter: async () => ({ requestDevice: async () => device }),
    getPreferredCanvasFormat: () => "bgra8unorm",
  } });
  t.after(() => delete navigator.gpu);
  const canvas = { getContext: () => ({ configure: () => assert.fail("Configured lost device") }) };
  const result = webgpu(canvas, () => assert.fail("Reported runtime loss during initialization"), new AbortController().signal);
  await compiling.promise;
  loss.resolve({ message: "lost during compilation" });
  await assert.rejects(result, /lost during compilation/);
  assert.equal(destroyed, 1);
});

test("WebGPU owns canvas configuration and ignores loss after disposal", async (t) => {
  const loss = Promise.withResolvers();
  const calls = [];
  const device = Object.assign(new EventTarget(), {
    lost: loss.promise,
    limits: { maxTextureDimension2D: 2048 },
    pushErrorScope() {},
    popErrorScope: async () => null,
    createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
    createRenderPipelineAsync: async () => ({}),
    createBuffer: ({ size }) => ({ destroy: () => calls.push(`buffer:${size}`) }),
    createSampler: () => ({}),
    createTexture: () => ({}),
    destroy() {
      calls.push("destroy");
      loss.resolve({ message: "destroyed" });
    },
  });
  for (const [target, key, value] of [
    [navigator, "gpu", {
      requestAdapter: async () => ({ requestDevice: async () => device }),
      getPreferredCanvasFormat: () => "bgra8unorm",
    }],
    [globalThis, "GPUBufferUsage", { UNIFORM: 1, COPY_DST: 2 }],
    [globalThis, "GPUTextureUsage", { TEXTURE_BINDING: 1, RENDER_ATTACHMENT: 2, COPY_DST: 4 }],
  ]) {
    Object.defineProperty(target, key, { configurable: true, value });
    t.after(() => delete target[key]);
  }
  const canvas = {
    getContext: () => ({
      configure: () => calls.push("configure"),
      unconfigure: () => calls.push("unconfigure"),
    }),
  };
  const backend = await webgpu(canvas, () => calls.push("lost"), new AbortController().signal);
  backend.resize(2048, 1);
  assert.throws(() => backend.resize(2049, 1), RangeError);
  assert.equal(canvas.width, 2048);
  backend.dispose();
  backend.dispose();
  device.dispatchEvent(new Event("uncapturederror"));
  await loss.promise;
  assert.deepEqual(calls, ["configure", "buffer:640", "unconfigure", "destroy"]);
});
