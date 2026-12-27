import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { asset } from "$app/paths";
import { atmosphere, ridgeBacklight, terrainLighting, twilightClock } from "./twilight.ts";
import { createSkyCycle } from "./sky-cycle.ts";

export const lightDirection = new T.Vector3().setFromSphericalCoords(
  1, T.MathUtils.degToRad(90 - 17), T.MathUtils.degToRad(-23),
);

type Lighting = T.WebGLCubeRenderTarget;

export function createSky(scene: T.Scene, renderer: T.WebGLRenderer, dark: boolean) {
  const cycle = createSkyCycle(dark);
  const progress = { value: Number(dark) };
  const sweep = { value: cycle.sweep };
  const viewportWidth = { value: 1 };
  const twilightUniforms = { progress, sweep, viewportWidth };
  const alpenglowColor = { value: new T.Color(0xff9966) };
  const moonColor = { value: new T.Color(0xb2cfff) };
  const dome = new T.Group();
  scene.add(dome);
  const dawnLight = { value: null as T.Texture | null };
  const moonLight = { value: null as T.Texture | null };
  const cache = new Map<boolean, Promise<Lighting | undefined>>();
  let disposed = false;
  let requested = dark;

  // The moon is at u≈0.60, elevation 14°. Align both panoramas to the valley.
  const rotation = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(0, 1, 0), T.MathUtils.degToRad(-77),
  );
  const axis = new T.Vector3(-1, 0, 0).applyAxisAngle(
    new T.Vector3(0, 1, 0), T.MathUtils.degToRad(-23),
  );
  rotation.premultiply(new T.Quaternion().setFromAxisAngle(axis, T.MathUtils.degToRad(3)));
  scene.environmentRotation.setFromQuaternion(rotation);
  // The GLB panorama stays fixed while its color and the terrain lighting change.
  function attach(model: T.Group) {
    model.traverse(mesh => {
      if (!(mesh instanceof T.Mesh)) return;
      const original = mesh.material;
      const clouds = original.emissiveMap ?? original.map;
      if (!clouds) throw new Error("Missing skybox panorama");
      clouds.wrapS = T.RepeatWrapping;
      mesh.material = new T.ShaderMaterial({
        side: T.DoubleSide, depthWrite: false, toneMapped: false,
        uniforms: {
          clouds: { value: clouds }, ...twilightUniforms,
          lightDirection: { value: lightDirection },
        },
        vertexShader: `
          varying vec3 localRay, worldRay;
          void main() {
            localRay = position;
            worldRay = mat3(modelMatrix) * position;
            gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
          }
        `,
        fragmentShader: `
          #include <common>
          uniform sampler2D clouds;
          ${twilightClock}
          uniform vec3 lightDirection;
          varying vec3 localRay, worldRay;
          ${atmosphere}
          void main() {
            // Reconstruct spherical UVs per pixel to avoid faceted clouds.
            vec3 ray = normalize(localRay);
            vec2 uv = vec2(atan(ray.y, ray.x) / (2.0 * PI),
                           asin(clamp(ray.z, -1.0, 1.0)) / PI) + 0.5;
            vec2 texel = 1.0 / vec2(textureSize(clouds, 0));
            vec2 flow = sin(31.0 * ray.xy + 17.0 * ray.z)
                      + 0.45 * sin(73.0 * ray.yz - 41.0 * ray.x);
            uv += smoothstep(0.02, 0.10, ray.z) * flow * texel * 6.0;
            vec3 day = textureLod(clouds, uv, 2.4).rgb;

            gl_FragColor = vec4(skyColor(day, normalize(worldRay)), 1.0);
            #include <colorspace_fragment>
          }
        `,
      });
      mesh.renderOrder = -100;
      original.dispose();
    });
    dome.add(model);
  }

  function orient(viewOffset: T.Vector3, right: T.Vector3) {
    // Keep the baked flare outside the valley view.
    const forward = Math.atan2(-viewOffset.x, -viewOffset.z);
    dome.rotation.set(0, forward - T.MathUtils.degToRad(220), 0);
    dome.rotateOnWorldAxis(right, T.MathUtils.degToRad(-5));
  }

  async function load(isDark: boolean): Promise<Lighting | undefined> {
    const source = isDark
      ? asset("hdri/qwantani_moonrise_puresky_1k.hdr")
      : asset("hdri/qwantani_dawn_puresky_1k.hdr");
    let texture: T.Texture | undefined;
    let generator: T.PMREMGenerator | undefined;
    try {
      texture = await new HDRLoader().loadAsync(source);
      if (disposed) return;
      generator = new T.PMREMGenerator(renderer);
      return generator.fromEquirectangular(texture);
    } catch (error) {
      console.warn("Sky lighting unavailable", error);
    } finally {
      generator?.dispose();
      texture?.dispose();
    }
  }

  async function select(isDark: boolean) {
    requested = isDark;
    if (!cache.has(isDark)) cache.set(isDark, load(isDark));
    const lighting = await cache.get(isDark);
    if (disposed) return;
    if (!lighting) cache.delete(isDark);
    if (requested !== isDark) return;
    if (lighting) {
      (isDark ? moonLight : dawnLight).value = lighting.texture;
      dawnLight.value ??= lighting.texture;
      moonLight.value ??= lighting.texture;
      scene.environment = lighting.texture;
    }
    cycle.setDark(isDark);
  }

  // Three sorts the shadow-casting sun before the unshadowed slope fill.
  const terrainLights = T.ShaderChunk.lights_fragment_begin
    .replace("directionalLight = directionalLights[ i ];", `
      directionalLight = directionalLights[ i ];
      directionalLight.color *= UNROLLED_LOOP_INDEX == 0 ? daylight : 1.0 - terrainNight;
      directionalLight.color += moonColor * (UNROLLED_LOOP_INDEX == 0 ? 0.37 : 0.14) * moonlight;
      directionalLight.color += alpenglowColor * alpenglow
        * (UNROLLED_LOOP_INDEX == 0 ? 1.8 : 0.52);`)
    .replace(/getDirectionalLightInfo\([\s\S]*?(?=RE_Direct\()/, (sun) => sun + ridgeBacklight)
    .replace("getHemisphereLightIrradiance(", "mix(2.3, 0.55, terrainNight) * getHemisphereLightIrradiance(");

  function bind(material: T.MeshStandardMaterial, height: number) {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        dawnLight, moonLight, moonColor, alpenglowColor, ...twilightUniforms,
        terrainHeight: { value: Math.max(height, 0.001) },
        sunDirection: { value: lightDirection },
      });
      // The terrain base is at world Y = 0. Use one range across all mesh tiles.
      shader.vertexShader = `uniform float terrainHeight;
        uniform vec3 sunDirection;
        varying vec2 terrainExposure;
        ${shader.vertexShader}`.replace("#include <project_vertex>", `
          #include <project_vertex>
          vec3 slope = transformNormalByInverseViewMatrix(normalize(transformedNormal), viewMatrix);
          terrainExposure.x = (modelMatrix * vec4(transformed, 1.0)).y / terrainHeight;
          terrainExposure.y = dot(slope, sunDirection);`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <envmap_physical_pars_fragment>", `
          ${twilightClock}
          varying vec2 terrainExposure;
          uniform vec3 moonColor, alpenglowColor;
          uniform samplerCube dawnLight, moonLight;
          float terrainNight;
          vec4 skyLight(vec3 direction, float lod) {
            if (terrainNight <= 0.0) return textureLod(dawnLight, direction, lod) * 0.55;
            if (terrainNight >= 1.0) return textureLod(moonLight, direction, lod) * 0.105;
            return mix(textureLod(dawnLight, direction, lod) * 0.55,
                       textureLod(moonLight, direction, lod) * 0.105, terrainNight);
          }
          ${T.ShaderChunk.envmap_physical_pars_fragment.replaceAll("textureLod( envMap,", "skyLight(")}`)
        .replace("#include <lights_fragment_begin>", `
          ${terrainLighting}
          ${terrainLights}`);
    };
  }

  return {
    select, bind, attach, orient,
    get progress() { return progress.value; },
    update(now: number, motion: boolean, camera: T.Camera) {
      dome.position.copy(camera.position);
      viewportWidth.value = Math.max(1, renderer.domElement.width);
      sweep.value = cycle.sweep;
      progress.value = cycle.advance(now, motion);
      return T.MathUtils.smoothstep(progress.value, 0.18, 0.93);
    },
    dispose() {
      disposed = true;
      for (const pending of cache.values()) void pending.then(light => light?.dispose());
      cache.clear();
    },
  };
}
