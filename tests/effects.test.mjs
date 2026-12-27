// Run with Node 24: node --test tests/effects.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Resolve the same relative TypeScript sources as the Vite build.
const root = new URL('../src/lib/effects/liquid-transition/', import.meta.url).href;
const hooks = registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.startsWith(root) && id.startsWith('.') && id.endsWith('.js')) {
      return next(id.slice(0, -3) + '.ts');
    }
    return next(id);
  },
});
const { scene } = await import('../src/lib/effects/liquid-transition/motion/scene.ts');
const { buildFlow } = await import('../src/lib/effects/liquid-transition/motion/converge.ts');
const { droplets, glass } = await import('../src/lib/effects/liquid-transition/config.ts');
const { createTransition } = await import('../src/lib/effects/liquid-transition/controller.ts');
hooks.deregister();

const viewports = [[1440, 900], [390, 844], [1024, 1024], [2560, 1080]];

test('mobile lens reduces distortion without changing travel in either orientation', () => {
  const { lens, mobileLensRatio } = glass.refraction;
  for (const reverse of [false, true]) {
    const motion = (w, h, p) => scene(w, h, 'lens', p, { reverse }).motion;
    assert.equal(motion(1440, 900, 0.5)[3], lens);
    assert.equal(motion(390, 844, 0.5)[3], lens * mobileLensRatio);
    const mid = motion(600, 900, 0.5)[3];
    assert.ok(mid > lens * mobileLensRatio && mid < lens);
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      const phone = motion(390, 844, p);
      assert.equal(phone[3], motion(844, 390, p)[3]);
      assert.equal(phone[1], motion(1440, 900, p)[1]);
      if (p === 0 || p === 1) assert.equal(phone[3], 0);
    }
  }
});

test('reverse lens moves immediately and rejoins the original curve halfway', () => {
  const travel = (p, reverse) => scene(1440, 900, 'lens', p, { reverse }).motion[1];
  assert.equal(Math.abs(travel(0, true)), 0);
  assert.ok(-travel(1 / 66, true) * 1440 > 10);
  for (let i = 1; i <= 100; i++) {
    const p = i / 100;
    assert.ok(travel(p, true) < travel((i - 1) / 100, true));
    if (p >= 0.5) assert.equal(travel(p, true), -travel(p, false));
  }
  assert.equal(travel(1, true), -1);
});

test('breakup covers the viewport before release, including edges and corners', () => {
  for (const [w, h] of viewports) {
    const { blobs } = scene(w, h, 'breakup', 0);
    // Sample between the points used to construct the coverage radii.
    for (let j = 0; j <= 55; j++) {
      for (let i = 0; i <= 93; i++) {
        assert.ok(blobs.some(({ x, y, r }) => Math.hypot(x - w * i / 93, y - h * j / 55) <= r));
      }
    }
    assert.equal(scene(w, h, 'breakup', 1).count, 0);
  }
});

test('converge honors the phase counts and never exceeds the shader capacity', () => {
  for (const seed of [0, 0.137, 0.5, 0.999]) {
    const { paths } = buildFlow(1440, 900, seed);
    const { phases } = droplets.converge;
    for (const [i, { start, count }] of phases.entries()) {
      const end = phases[i + 1]?.start ?? 1;
      assert.equal(paths.filter(d => d.hit >= start && d.hit < end).length, count);
    }
    assert.ok(paths.slice(1).every(d => d.launch >= paths[0].hit));
    for (const { launch, hit, finish } of paths) {
      assert.ok(launch < hit && hit <= finish && finish <= 1);
      const active = paths.filter(d => d.launch <= launch && launch < d.finish);
      assert.ok(active.length <= 15);
    }
  }
});

test('pool area follows absorption alone, including at exact contact times', () => {
  const { timeline, paths, view } = buildFlow(390, 844, 0.42);
  const [lead, ...rest] = paths;
  const total = rest.reduce((sum, d) => sum + d.radius ** 2, 0);
  assert.equal(timeline.poolAt(lead.hit), lead.radius);
  for (const time of paths.flatMap(d => [d.hit, (d.hit + d.finish) / 2, d.finish])) {
    let area = 0;
    for (const d of rest) {
      const u = Math.max(0, Math.min(1, (time - d.hit) / (d.finish - d.hit)));
      area += d.radius ** 2 * (u * u * (3 - 2 * u));
    }
    const expected = lead.radius ** 2 + (view.cover ** 2 - lead.radius ** 2) * area / total;
    assert.ok(Math.abs(timeline.poolAt(time) ** 2 - expected) < 1e-7);
  }
});

test('seeking and reversing reproduce the same geometry across resizes', () => {
  for (const [w, h] of viewports) {
    for (const mode of ['converge', 'breakup']) {
      for (let i = 0; i <= 128; i++) {
        const forward = scene(w, h, mode, i / 128, { seed: 0.75 });
        const back = scene(w, h, mode, 1 - i / 128, { seed: 0.75, reverse: true });
        assert.deepEqual(forward.blobs, back.blobs);
        assert.equal(forward.circles.length, 64);
        assert.equal(forward.offsets.length, 2 * forward.count);
        assert.ok(forward.circles.every(Number.isFinite));
      }
    }
    assert.ok(scene(w, h, 'converge', 1).blobs[0].r >= Math.hypot(w, h) / 2);
  }
});

test('a mounted transition reuses its renderer across forward, cancelled and reverse runs', async t => {
  const frames = new Map(), layers = new Set(), draws = [], backends = [];
  let id = 0;
  const ctx = {
    setTransform() {}, fillRect() {}, clearRect() {}, save() {}, restore() {},
    beginPath() {}, arc() {}, clip() {}, drawImage(image) { draws.push(image); },
  };
  const host = { append(node) { layers.add(node); } };
  const globals = {
    document: { createElement: () => ({
      setAttribute() {}, style: {}, clientWidth: 900, clientHeight: 600, getContext: () => ctx,
      after: host.append, append() {}, remove() { layers.delete(this); },
    }) },
    window: { devicePixelRatio: 3, addEventListener() {}, removeEventListener() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame(cb) { frames.set(++id, cb); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
  };
  Object.assign(globalThis, globals);
  t.after(() => { for (const key of Object.keys(globals)) delete globalThis[key]; });
  function advance(now) {
    assert.equal(frames.size, 1);
    const [key, cb] = frames.entries().next().value;
    frames.delete(key);
    cb(now);
  }
  const renderer = createTransition(host, {
    backend: 'CSS', onBackend: name => backends.push(name), paint() {},
  });
  await Promise.resolve();
  assert.deepEqual(backends, ['…', 'CSS']);
  assert.equal(frames.size, 0);
  const original = [...layers];
  const outgoing = { width: 1800, height: 1200 }, incoming = { ...outgoing };
  const painted = [], errors = [];
  const backdrop = { ...outgoing };
  const run = {
    grid: false, duration: 100, pages: { incoming, outgoing, backdrop },
    paint: (_, next) => painted.push(next), onError: error => errors.push(error),
  };
  renderer.play('converge', run);
  advance(0);
  advance(100);
  assert.equal(draws[0], backdrop);
  assert.equal(draws.filter(image => image === backdrop).length, 1);
  assert.ok(draws.includes(incoming));
  assert.equal(frames.size, 0);
  renderer.play('converge', run);
  renderer.stop();
  assert.equal(frames.size, 0);
  renderer.play('converge', { ...run, reverse: true });
  advance(200);
  assert.equal(draws.filter(image => image === backdrop).length, 2);
  assert.ok(draws.includes(outgoing));
  assert.deepEqual(errors, []);
  assert.deepEqual(painted, [false, true]);
  for (const reverse of [false, true]) {
    draws.length = painted.length = 0;
    renderer.play('lens', { ...run, reverse });
    advance(300);
    assert.equal(draws[0], backdrop);
    assert.deepEqual(painted, [true, false]);
    assert.equal(scene(900, 600, "lens", 0.5, { reverse }).motion[1], reverse ? -0.5 : 0.5);
    assert.deepEqual(errors, []);
  }
  assert.ok(original.every(layer => layers.has(layer)));
  renderer.destroy();
  assert.equal(layers.size, 0);
  assert.equal(frames.size, 0);
});
