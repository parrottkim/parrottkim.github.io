import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderViewport, extendedFov, createSceneHost } from '../src/lib/effects/renderer/viewport.ts';
test('symmetric extension reproduces measured mobile geometry', () => {
  assert.deepEqual(renderViewport(695,735,695,852,true), {visible:695,extra:189,height:1073});
  assert.deepEqual(renderViewport(695,735,695,852,false), {visible:695,extra:0,height:695});
});
test('vertical projection preserves pixel focal length', () => {
  for (const base of [30,48,56,60,90]) {
    const fov = extendedFov(base,695,1073);
    assert.ok(Math.abs(695/Math.tan(base*Math.PI/360)-1073/Math.tan(fov*Math.PI/360)) < 1e-9);
  }
});


test("scene host pins mobile document scroll, remeasures on width change, and resets", (t) => {
  let probeCount = 0;
  const style = () => ({
    setProperty(key, value) { this[key] = value; },
    removeProperty(key) { delete this[key]; },
  });
  const host = { style: style(), dataset: {} };
  const content = { parentNode: { insertBefore(node, before) {
    assert.equal(node, host);
    assert.equal(before, content);
    host.parentNode = this;
  } } };
  const body = {
    style: style(),
    append() { probeCount++; },
    prepend(node) { node.parentNode = this; },
  };
  const window = {
    scrollY: 0, screen: { width: 390, height: 852 },
    scrollTo(x, y) { assert.equal(x, 0); this.scrollY = y; },
  };
  const bindings = {
    window, innerWidth: 390, innerHeight: 695,
    document: {
      body, documentElement: { clientHeight: 695 },
      createElement: () => ({ style: {}, offsetHeight: 735, remove() {} }),
    },
  };
  for (const [key, value] of Object.entries(bindings)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  const viewport = createSceneHost({ host, content });
  viewport.resize(false);
  assert.equal(probeCount, 0);
  viewport.resize(true);
  assert.equal(viewport.extra, 189);
  assert.equal(host.parentNode, body);
  assert.equal(host.style.height, "1073px");
  assert.equal(body.style["--scene-overscan"], "189px");
  window.scrollY = 0;
  viewport.sync();
  assert.equal(window.scrollY, 189);
  viewport.resize(true);
  assert.equal(probeCount, 1);
  globalThis.innerWidth = 400;
  viewport.resize(true);
  assert.equal(probeCount, 2);
  viewport.resize(false);
  viewport.reset();
  assert.equal(viewport.extra, 0);
  assert.equal(window.scrollY, 0);
  assert.equal(host.parentNode, content.parentNode);
  assert.equal(host.dataset.extended, undefined);
  assert.equal(host.style.height, undefined);
  assert.equal(host.style.transform, undefined);
  assert.equal(body.style["--scene-overscan"], undefined);
});
