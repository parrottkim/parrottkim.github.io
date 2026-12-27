import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import * as T from "three";

const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === "$app/paths") {
      return { shortCircuit: true, url: "data:text/javascript,export const asset=x=>x" };
    }
    return next(id);
  },
});
const { createSky } = await import("../src/lib/components/sections/hero/sky.ts");
hooks.deregister();

test("sky and terrain use separate lighting stages on the same reversible clock", () => {
  for (const dark of [false, true]) {
    const scene = new T.Scene();
    const sky = createSky(scene, { domElement: { width: 1170 } }, dark);
    const model = new T.Group();
    const dome = new T.Mesh(new T.SphereGeometry(), new T.MeshBasicMaterial({ map: new T.Texture() }));
    model.add(dome);
    sky.attach(model);

    const material = new T.MeshStandardMaterial();
    sky.bind(material, 26);
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader);
    sky.update(0, true, new T.PerspectiveCamera());
    for (const key of ["progress", "sweep", "viewportWidth"]) {
      assert.equal(dome.material.uniforms[key], shader.uniforms[key]);
    }
    assert.equal(shader.uniforms.progress.value, Number(dark));
    assert.equal(shader.uniforms.viewportWidth.value, 1170);
    assert.equal(shader.uniforms.terrainHeight.value, 26);
    assert.match(dome.material.fragmentShader, /skyColor\(day, normalize\(worldRay\)\)/);
    assert.match(shader.vertexShader, /terrainExposure.y = dot\(slope, sunDirection\)/);
    assert.match(shader.fragmentShader, /directionalLight.color \+= alpenglowColor/);
    assert.match(shader.fragmentShader, /getShadow\( directionalShadowMap[^]*directSpecular \+= directLight.color \* rim[^]*RE_Direct\(/);
    assert.match(shader.fragmentShader, /sunsetBloom\(\)\) \* \(1\.0 - moonlight\)/);
    assert.match(shader.fragmentShader, /skyLight\( envMapRotation/);
    assert.doesNotMatch(shader.fragmentShader, /textureLod\( envMap,/);
    sky.dispose();
  }
});
