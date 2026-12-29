import assert from "node:assert/strict";
import test from "node:test";
import { calculateTransitionScene } from "#lib/effects/liquid-transition/motion/transition-scene.ts";
import { buildFlow } from "#lib/effects/liquid-transition/motion/converge.ts";
import { droplets, glass } from "#lib/effects/liquid-transition/config.ts";
import { resolveTransition } from "#lib/effects/liquid-transition/direction.ts";
import { RenderGraph, TargetPool } from "#lib/effects/renderer/graph.ts";
import { opticsFor } from "#lib/effects/liquid-transition/engine/optics.ts";

const viewports = [[1440, 900], [390, 844], [1024, 1024], [2560, 1080]];

test('phone lenses reduce distortion without changing forward or reverse travel', () => {
  const { lens, lensMobile } = glass.refraction;
  assert.equal(lens, 0.3);
  assert.equal(lensMobile, lens / 4);
  for (const reverse of [false, true]) {
    for (const [w, h, visibleHeight, peak] of [
      [1440, 900, 900, lens], [1024, 768, 768, lens],
      [390, 844, 844, lensMobile], [844, 390, 390, lensMobile],
      [402, 1098, 714, lensMobile], [874, 602, 402, lensMobile],
    ]) {
      const motion = p => calculateTransitionScene(w, h, 'lens', p, { reverse, visibleHeight }).motion;
      assert.equal(motion(0.5)[3], peak);
      for (let i = 0; i <= 100; i++) {
        const p = i / 100;
        const current = motion(p);
        const desktop = calculateTransitionScene(1440, 900, 'lens', p, { reverse }).motion;
        assert.equal(current[3], desktop[3] * (peak / lens));
        assert.equal(current[1], desktop[1]);
        if (p === 0 || p === 1) assert.equal(current[3], 0);
      }
    }
  }
});

test('optical settings and converge rim use the same CSS thickness at every size', () => {
  for (const [w, h] of [...viewports, [402, 714], [714, 402], [600, 900]]) {
    for (const mode of ['converge', 'lens']) {
      const optics = opticsFor(calculateTransitionScene(w, h, mode, 0.5));
      assert.deepEqual(optics, opticsFor(calculateTransitionScene(1440, 900, mode, 0.5)));
      assert.equal(optics.thickness, 20);
      const { view } = buildFlow(w, h, 0.42);
      assert.equal(view.cover, Math.hypot(w/2,h/2) + optics.thickness + 1);
    }
  }
});

test('reverse lens moves immediately and rejoins the original curve halfway', () => {
  const travel = (p, reverse) => calculateTransitionScene(1440, 900, 'lens', p, { reverse }).motion[1];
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
    const { blobs } = calculateTransitionScene(w, h, 'breakup', 0);
    // 반경 계산에 쓰지 않은 지점에서도 빈틈이 없는지 확인한다.
    for (let j = 0; j <= 55; j++) {
      for (let i = 0; i <= 93; i++) {
        assert.ok(blobs.some(({ x, y, r }) => Math.hypot(x - w * i / 93, y - h * j / 55) <= r));
      }
    }
    assert.equal(calculateTransitionScene(w, h, 'breakup', 1).count, 0);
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
        const forward = calculateTransitionScene(w, h, mode, i / 128, { seed: 0.75 });
        const back = calculateTransitionScene(w, h, mode, 1 - i / 128, { seed: 0.75, reverse: true });
        assert.deepEqual(forward.blobs, back.blobs);
        assert.equal(forward.circles.length, 64);
        assert.equal(forward.offsets.length, 2 * forward.count);
        assert.ok(forward.circles.every(Number.isFinite));
      }
    }
    assert.ok(calculateTransitionScene(w, h, 'converge', 1).blobs[0].r >= Math.hypot(w, h) / 2);
  }
});

test('site navigation reuses targets, retains interrupted frames, and swaps converge inputs on return', () => {
  const width = 900, height = 600;
  const graph = new RenderGraph();
  const created = [], released = [];
  const targets = new TargetPool(() => {
    const target = {};
    created.push(target);
    return target;
  }, target => released.push(target));
  targets.resize(width, height);

  let presented;
  const draws = [];
  const renderer = {
    transition(plain, ink, output, motion, dpr) {
      const textures = [plain, ink, output].map(slot => targets.get(slot));
      assert.equal(new Set(textures).size, 3);
      draws.push({ textures, motion, dpr });
    },
    composite(slot) { presented = targets.get(slot); },
  };
  graph.present(renderer, [], 2);
  const original = presented;
  const away = resolveTransition('/', '/about');
  const home = resolveTransition('/about', '/');
  assert.deepEqual(away, { mode: 'converge', reverse: false });
  assert.deepEqual(home, { mode: 'converge', reverse: true });
  const motion = (direction, progress) => calculateTransitionScene(width, height,
    direction.mode ?? 'lens', progress, { reverse: direction.reverse, seed: 0.75 });

  graph.freeze();
  graph.present(renderer, [], 2, motion(away, 0.75));
  const [plain, incoming, mixed] = draws[0].textures;
  assert.equal(plain, original);
  assert.equal(presented, mixed);
  assert.equal(draws[0].dpr, 2);

  graph.freeze();
  graph.present(renderer, [], 2, undefined, true);
  assert.equal(presented, mixed);
  assert.equal(draws.length, 1);
  graph.present(renderer, [], 2);
  assert.equal(presented, targets.get(graph.next));
  assert.equal(draws.length, 1);

  graph.freeze();
  graph.present(renderer, [], 2, motion(home, 0.25));
  assert.deepEqual(draws[1].textures, [targets.get(graph.next), targets.get(graph.previous),
    targets.get(graph.mixed)]);
  assert.deepEqual(draws[1].motion.blobs, draws[0].motion.blobs);

  for (const direction of [resolveTransition('/about', '/works', 1), resolveTransition('/works', '/about', -1)]) {
    graph.freeze();
    graph.present(renderer, [], 2, motion(direction, 0.5));
    const draw = draws.at(-1);
    assert.deepEqual(draw.textures.slice(0, 2), [targets.get(graph.previous), targets.get(graph.next)]);
    assert.equal(draw.motion.motion[1], direction.reverse ? -0.5 : 0.5);
  }
  assert.deepEqual(created, [plain, incoming, mixed]);
  assert.deepEqual(released, []);
  targets.dispose();
  assert.deepEqual(released, created);
});

test('frame collapse sends a centered shrinking rounded rectangle to the GPU', () => {
  const width = 900, height = 600;
  const frame = p => calculateTransitionScene(width, height, 'collapse', p, { collapseStyle: 'frame' });
  const { motion: [shape, side, aspect, corner], circles } = frame(0.5);
  assert.equal(shape, 7);
  assert.equal(aspect, width / height);
  assert.ok(side > 0 && side < 1);
  assert.ok(corner > 0);
  assert.deepEqual(circles.slice(0, 2), [aspect / 2, 0.5]);
  assert.ok(Math.abs(circles[2] - (side / 2 + corner)) < 1e-12);
  assert.ok(circles[3] > 0.94 && circles[3] < 1);
  assert.equal(frame(0).motion[3], 0);
  assert.equal(frame(1).count, 0);
});
