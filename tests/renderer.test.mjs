import { registerHooks } from "node:module";
import { get } from "svelte/store";

import { test } from "node:test";
import assert from "node:assert/strict";
import { RenderGraph, TargetPool } from "../src/lib/effects/renderer/graph.ts";

test("transition reads two distinct scenes and glass sees this frame, including interruption", () => {
  const graph = new RenderGraph();
  const calls = [];
  const backend = {
    transition(a, b, out) {
      calls.push([a, b, out]);
    },
    composite(id) {
      calls.push(id);
    },
  };
  graph.present(backend, [], 1);
  assert.equal(calls.pop(), graph.next);
  for (let i = 0; i < 100; i++) {
    const last = graph.visible;
    graph.freeze();
    assert.equal(graph.previous, last);
    assert.equal(new Set([graph.next, graph.previous, graph.mixed]).size, 3);
    graph.present(backend, [], 1, undefined, true);
    assert.deepEqual(calls.splice(0), [last]);
    const reveal = i % 2 === 0;
    graph.present(backend, [], 2, { reveal });
    assert.deepEqual(calls.splice(0), [
      [reveal ? last : graph.next, reveal ? graph.next : last, graph.mixed],
      graph.mixed,
    ]);
    if (i % 3 === 0) {
      graph.present(backend, [], 1);
      assert.equal(calls.pop(), graph.next);
    }
  }
});

test("targets are lazy, bounded across repeated navigation, and released exactly once", () => {
  let created = 0;
  const live = new Set();
  const pool = new TargetPool(
    (width, height) => {
      const resource = { width, height, id: ++created };
      live.add(resource);
      return resource;
    },
    (resource) => assert.ok(live.delete(resource)),
  );
  pool.resize(390, 844);
  const graph = new RenderGraph();
  const first = pool.get(graph.next);
  assert.equal(created, 1);
  assert.equal(first, pool.get(graph.next));
  for (let i = 0; i < 1000; i++) {
    graph.freeze();
    for (const id of [graph.previous, graph.next, graph.mixed]) pool.get(id);
    graph.visible = i % 2 ? graph.mixed : graph.next;
    pool.resize(390, 844);
  }
  assert.equal(created, 3);
  pool.resize(780, 1688);
  assert.equal(live.size, 0);
  assert.equal(pool.get(graph.next).width, 780);
  pool.dispose();
  pool.dispose();
  assert.equal(live.size, 0);
  assert.throws(() => pool.get(1), /viewport/);
});

test("failed composite does not replace the last presented target", () => {
  const graph = new RenderGraph();
  const previous = graph.visible;
  graph.freeze();
  assert.throws(() => graph.present({
    transition() {},
    composite() { throw Error("composite failed"); },
  }, [], 1, { reveal: true }), /composite failed/);
  assert.equal(graph.visible, previous);
});

// Run the site controller and frame queue with browser and device boundaries replaced.
const rendererMocks = "__portfolioRendererTest";
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith("/page-renderer.ts") ||
        context.parentURL?.endsWith("/page-scene.ts")) {
      const exportName = {
        "../renderer/backends/webgpu.ts": "webgpu",
        "../renderer/backends/webgl.ts": "webgl",
        "#lib/hero/landscape.ts": "createLandscape",
      }[specifier];
      if (exportName) {
        return {
          url: `data:text/javascript,export const ${exportName} = globalThis.${rendererMocks}.${exportName}`,
          shortCircuit: true,
        };
      }
    }
    return next(specifier, context);
  },
});

globalThis[rendererMocks] = {
  webgpu: (...args) => globalThis[rendererMocks].startGPU(...args),
  webgl: (...args) => globalThis[rendererMocks].startGL(...args),
  createLandscape: () => ({
    night: 0,
    draw(_now, _delta, ring) {
      this.introProgress = ring.introProgress;
      return ring.waiting ? "waiting" : "idle";
    },
    dispose() {},
  }),
};
const { createPageRenderer } = await import("../src/lib/effects/liquid-transition/page-renderer.ts");
const { transitioning, showDestination } = await import("../src/lib/effects/liquid-transition/transition-state.ts");
hooks.deregister();

function rendererFixture(t, preference, { gpu = true } = {}) {
  const paints = [];
  const devices = [];
  const hardware = globalThis[rendererMocks];
  let frame;
  let time = 0;
  let canvas;
  let observers = 0;
  const flags = (matches = false) => Object.assign(new EventTarget(), { matches });
  const scrollport = Object.assign(new EventTarget(), { scrollTop: 0, hasAttribute: () => true });
  let page = { name: "home" };
  const content = Object.assign(new EventTarget(), {
    dataset: {}, inert: false,
    querySelector() { return page; },
    hasAttribute() { return "painted" in this.dataset; },
    removeAttribute() { delete this.dataset.painted; },
  });
  const host = {
    clientWidth: 400, clientHeight: 600, style: {}, hidden: true,
    replaceChildren(node) { canvas = node; },
  };
  const window = Object.assign(new EventTarget(), { devicePixelRatio: 1 });
  const document = Object.assign(new EventTarget(), {
    hidden: false, fonts: Object.assign(new EventTarget(), { status: "loaded" }),
    documentElement: { dataset: {}, style: { removeProperty() {} }, querySelectorAll: () => [] },
    querySelectorAll: () => [],
    createRange: () => ({ detach() {} }),
    createElement() {
      return Object.assign(new EventTarget(), {
        dataset: {}, remove() { if (canvas === this) canvas = undefined; },
        getContext(kind) { return kind === "2d" ? {} : { isContextLost: () => Boolean(this.lost) }; },
      });
    },
  });
  class Observer {
    constructor() { observers++; }
    observe() {}
    disconnect() { observers--; }
  }
  const bindings = {
    window, document, navigator: gpu ? { gpu: {} } : {}, matchMedia: () => flags(),
    ResizeObserver: Observer, MutationObserver: Observer, Element: EventTarget,
    getComputedStyle: () => ({ getPropertyValue: () => "#000000" }),
    requestAnimationFrame: (callback) => { frame = callback; return 1; },
    cancelAnimationFrame: () => { frame = undefined; },
  };
  for (const [key, value] of Object.entries(bindings)) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => prior ? Object.defineProperty(globalThis, key, prior) : delete globalThis[key]);
  }
  t.mock.method(console, "warn", () => {});
  function makeBackend(kind, output) {
    const backend = {
      kind, canvas: output, calls: [], disposed: 0,
      resize(...size) { this.calls.push(["resize", ...size]); },
      landscape() {},
      scene(target, params, batch) { this.calls.push(["scene", target, params[15], batch]); },
      transition(a, b, out, motion) { this.calls.push(["transition", a, b, out, motion.reveal]); },
      composite(target) {
        if (this.error) throw this.error;
        this.calls.push(["composite", target]);
      },
      dispose() { this.disposed++; },
    };
    devices.push(backend);
    return backend;
  }
  hardware.startGPU = (node, fail) => {
    const backend = makeBackend("WebGPU", node);
    backend.fail = fail;
    return Promise.resolve(backend);
  };
  hardware.startGL = (node) => makeBackend("WebGL2", node);
  const fixture = {
    content, host, window, document, hardware, devices, paints, makeBackend, scrollport,
    set page(route) {
      page = Object.assign(route, {
        closest: () => scrollport,
        querySelectorAll: () => [],
        querySelector: () => route.waiting || route.ring ? route : null,
      });
    },
    get canvas() { return canvas; }, get observers() { return observers; },
    mount: (revealed = true) => createPageRenderer({ host, content }, () => ({ backend: preference, duration: 100 }), {},
      (status) => paints.push(status), () => revealed),
    frame(step = 17) {
      assert.ok(frame, "frame queued");
      const callback = frame;
      frame = undefined;
      callback(time += step);
    },
    get frameQueued() { return Boolean(frame); },
  };
  fixture.page = page;
  return fixture;
}

test("ring handoff requires a presented intro frame and clears on unpaint", (t) => {
  const f = rendererFixture(t, "WebGL2");
  f.page = { ring: true };
  const renderer = f.mount(false);
  f.frame();
  assert.equal(f.content.dataset.ringReady, undefined);
  f.page = { ring: true, introProgress: 0 };
  f.window.dispatchEvent(new Event("resize"));
  f.frame();
  assert.equal(f.content.dataset.ringReady, "");
  f.devices[0].error = Error("submit failed");
  f.window.dispatchEvent(new Event("resize"));
  f.frame();
  assert.equal(f.content.dataset.ringReady, undefined);
  renderer.dispose();
});

test("site tries WebGPU, handles render failure and context loss, then restores WebGL2", async (t) => {
  const f = rendererFixture(t, "Auto");
  const renderer = f.mount();
  assert.deepEqual(f.paints, []);
  await Promise.resolve();
  assert.equal(f.canvas.dataset.backend, "WebGPU");
  assert.equal(f.content.hasAttribute(), false);
  f.frame();
  assert.equal(f.paints.at(-1), "presented");
  const [gpu] = f.devices;
  gpu.error = Error("submit failed");
  f.window.dispatchEvent(new Event("resize"));
  f.frame();
  const [, gl] = f.devices;
  assert.equal(gl.kind, "WebGL2");
  assert.equal(gpu.disposed, 1);
  gpu.fail(Error("stale device lost"));
  assert.equal(f.devices.length, 2);
  assert.equal(f.content.hasAttribute(), false);
  f.frame();
  assert.equal(f.content.hasAttribute(), true);

  const lostCanvas = f.canvas;
  const lost = new Event("webglcontextlost", { cancelable: true });
  lostCanvas.dispatchEvent(lost);
  assert.equal(lost.defaultPrevented, true);
  assert.equal(f.observers, 3);
  assert.equal(gl.disposed, 1);
  assert.equal(f.paints.at(-1), "fallback");
  assert.equal(f.host.hidden, true);
  assert.equal(f.content.hasAttribute(), false);
  assert.equal(f.frameQueued, false);
  lostCanvas.dispatchEvent(new Event("webglcontextrestored"));
  assert.notEqual(f.canvas, lostCanvas);
  f.frame();
  assert.equal(f.paints.at(-1), "presented");
  renderer.dispose();
  renderer.dispose();
  lostCanvas.dispatchEvent(new Event("webglcontextrestored"));
  f.window.dispatchEvent(new Event("resize"));
  assert.equal(f.devices.length, 3);
  assert.equal(f.devices[2].disposed, 1);
  assert.equal(f.observers, 0);
  assert.equal(f.frameQueued, false);
  assert.equal(f.content.hasAttribute(), false);
});

test("backend selection, rejection fallback, and stale initialization", async (t) => {
  await t.test("WebGPU rejection and WebGL2 rejection leave usable HTML", async (t) => {
    const f = rendererFixture(t, "WebGPU");
    f.hardware.startGPU = async () => { throw Error("adapter missing"); };
    f.hardware.startGL = () => { throw Error("context missing"); };
    const renderer = f.mount();
    await Promise.resolve();
    assert.deepEqual(f.paints, ["fallback"]);
    assert.equal(f.host.hidden, true);
    assert.equal(f.content.inert, false);
    renderer.dispose();
  });
  await t.test("HTML does not create a device and stale commits cannot reset scroll", (t) => {
    const f = rendererFixture(t, "HTML");
    const renderer = f.mount();
    const old = renderer.navigate({ reverse: false });
    const current = renderer.navigate({ reverse: true });
    old.cancel();
    old.commit(() => assert.fail("stale scroll reset"));
    let reset = 0;
    current.commit(() => reset++);
    assert.equal(reset, 1);
    assert.deepEqual(f.paints, ["fallback"]);
    assert.equal(f.devices.length, 0);
    assert.equal(f.observers, 0);
    renderer.dispose();
  });
  await t.test("late GPU completion after dispose is released without publication", async (t) => {
    const f = rendererFixture(t, "Auto");
    const pending = Promise.withResolvers();
    f.hardware.startGPU = (node) => {
      pending.backend = f.makeBackend("WebGPU", node);
      return pending.promise;
    };
    const renderer = f.mount();
    renderer.dispose();
    pending.resolve(pending.backend);
    await pending.promise;
    assert.equal(pending.backend.disposed, 1);
    assert.deepEqual(f.paints, []);
    assert.equal(f.frameQueued, false);
    assert.equal(f.canvas, undefined);
  });
  await t.test("Auto skips missing WebGPU; WebGL2 render failure releases its listeners", (t) => {
    const f = rendererFixture(t, "Auto", { gpu: false });
    const renderer = f.mount();
    const badCanvas = f.canvas;
    assert.equal(badCanvas.dataset.backend, "WebGL2");
    f.devices[0].error = Error("draw failed");
    f.frame();
    assert.equal(f.paints.at(-1), "fallback");
    assert.equal(f.content.hasAttribute(), false);
    assert.equal(f.devices[0].disposed, 1);
    assert.equal(f.observers, 0);
    badCanvas.dispatchEvent(new Event("webglcontextrestored"));
    assert.equal(f.devices.length, 1);
    renderer.dispose();
  });
});

test("site freezes the last frame across waiting and re-navigation, then resets on DPR change", (t) => {
  const f = rendererFixture(t, "WebGL2");
  const renderer = f.mount();
  const [device] = f.devices;
  assert.equal(device.kind, "WebGL2");
  const last = () => device.calls.filter(([kind]) => kind === "composite").at(-1)[1];
  f.frame();
  const home = last();
  const outbound = renderer.navigate({ reverse: false });
  assert.equal(get(transitioning), true);
  assert.equal(f.content.inert, true);
  f.page = { name: "work", waiting: true };
  let resets = 0;
  outbound.commit(() => resets++);
  f.frame();
  assert.equal(last(), home);
  assert.equal(get(showDestination), false);
  f.page = { name: "work" };
  f.window.dispatchEvent(new Event("resize"));
  f.frame(1000);
  assert.equal(get(showDestination), false, "transition starts at zero after waiting");
  f.frame(17);
  assert.equal(get(showDestination), true);
  const mixed = last();
  const interrupted = renderer.navigate({ reverse: true });
  const inbound = renderer.navigate({ reverse: false });
  interrupted.cancel();
  interrupted.commit(() => assert.fail("stale scroll reset"));
  f.frame();
  assert.equal(last(), mixed);
  f.page = { name: "about" };
  inbound.commit(() => resets++);
  f.frame();
  f.frame(100);
  assert.equal(get(transitioning), false);
  assert.equal(f.content.inert, false);
  assert.equal(resets, 2);
  const beforeScroll = device.calls.filter(([kind]) => kind === "scene").at(-1);
  f.scrollport.scrollTop = 150;
  const scroll = new Event("scroll");
  Object.defineProperty(scroll, "target", { value: f.scrollport });
  f.content.dispatchEvent(scroll);
  f.frame();
  const afterScroll = device.calls.filter(([kind]) => kind === "scene").at(-1);
  assert.equal(afterScroll[2], 0.5);
  assert.equal(afterScroll[3], beforeScroll[3], "scroll reuses the scene batch");

  const resizing = renderer.navigate({ reverse: false });
  resizing.commit(() => {});
  assert.equal(get(transitioning), true);
  f.window.devicePixelRatio = 2;
  f.frame();
  assert.equal(get(transitioning), false);
  assert.deepEqual(device.calls.filter(([kind]) => kind === "resize"), [["resize", 400, 600], ["resize", 800, 1200]]);
  assert.equal(f.content.hasAttribute(), true);
  f.document.hidden = true;
  f.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.frameQueued, false);
  f.document.hidden = false;
  f.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.frameQueued, true);
  renderer.dispose();
});
