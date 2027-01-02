import test from 'node:test';
import assert from 'node:assert/strict';
import { galleryPose, curvature, spacing } from '../src/lib/works/gallery.ts';
test('gallery center and symmetric arc', () => {
  assert.equal(curvature, .6); assert.equal(spacing, 1.05);
  assert.deepEqual(galleryPose(0, 300), { x: 0, z: 0, angle: 0 });
  const a = galleryPose(1, 300), b = galleryPose(-1, 300);
  assert.equal(a.x, -b.x); assert.equal(a.z, b.z); assert.equal(a.angle, -b.angle);
  assert.ok(a.z < 0);
});
