import * as T from "three";
import { atmosphere, ridgeBacklight, terrainLighting, twilightClock } from "./twilight.ts";
import { cloudLayers } from "./clouds.ts";
import { createSkyCycle } from "./sky-cycle.ts";

const zenithAngle = T.MathUtils.degToRad(90 - 17);
const azimuth = T.MathUtils.degToRad(-23);
export const lightDirection = new T.Vector3().setFromSphericalCoords(1, zenithAngle, azimuth);

type Lighting = T.WebGLCubeRenderTarget;

export function createSky(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  dark: boolean,
  loadLighting: (dark: boolean) => Promise<T.Texture>,
) {
  const cycle = createSkyCycle(dark);
  const diskDirection = lightDirection.clone();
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
  const skyMaterials = new Set<T.ShaderMaterial>();
  const wrappedClouds = new Map<T.Texture, T.Texture>();
  let disposed = false;
  let requested = dark;

  // 달의 위치(u≈0.60, 고도 14°)를 기준으로 두 파노라마를 계곡에 맞춘다.
  const rotation = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(0, 1, 0),
    T.MathUtils.degToRad(-77),
  );
  const axis = new T.Vector3(-1, 0, 0).applyAxisAngle(
    new T.Vector3(0, 1, 0),
    T.MathUtils.degToRad(-23),
  );
  rotation.premultiply(new T.Quaternion().setFromAxisAngle(axis, T.MathUtils.degToRad(3)));
  scene.environmentRotation.setFromQuaternion(rotation);

  function attach(model: T.Group) {
    model.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh)) return;
      const original = mesh.material;
      const clouds =
        original instanceof T.MeshStandardMaterial
          ? (original.emissiveMap ?? original.map)
          : original instanceof T.MeshBasicMaterial
            ? original.map
            : null;
      if (!clouds) {
        throw new Error("Missing skybox panorama");
      }
      let panorama = clouds;
      if (clouds.wrapS !== T.RepeatWrapping) {
        panorama = wrappedClouds.get(clouds) ?? clouds.clone();
        panorama.wrapS = T.RepeatWrapping;
        wrappedClouds.set(clouds, panorama);
      }
      const material = new T.ShaderMaterial({
        side: T.DoubleSide,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          clouds: { value: panorama },
          ...twilightUniforms,
          lightDirection: { value: diskDirection },
        },
        vertexShader: `
          varying vec3 viewRay, worldRay;
          void main() {
            viewRay = mat3(modelViewMatrix) * position;
            worldRay = mat3(modelMatrix) * position;
            gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
          }
        `,
        fragmentShader: `
          #include <common>
          uniform sampler2D clouds;
          ${twilightClock}
          uniform vec3 lightDirection;
          varying vec3 viewRay, worldRay;
          ${atmosphere}

          ${cloudLayers}

          void main() {
            // 원근을 제거한 화면 평면에서 구름의 높이와 모양을 고정한다.
            vec2 plane = viewRay.xy / -viewRay.z;
            float travel = sweep * smoothstep(0.18, 0.82, progress);
            float u = plane.x / (2.0 * PI) - 0.032 + travel;
            float height = (plane.y + 0.15) / PI;
            vec3 day = cloudSky(u, height);

            gl_FragColor = vec4(skyColor(day, normalize(worldRay)), 1.0);
            #include <colorspace_fragment>
          }
        `,
      });
      skyMaterials.add(material);
      mesh.material = material;
      mesh.renderOrder = -100;
    });
    dome.add(model);
  }

  async function load(isDark: boolean): Promise<Lighting | undefined> {
    let texture: T.Texture | undefined;
    let generator: T.PMREMGenerator | undefined;
    try {
      const source = await loadLighting(isDark);
      if (disposed) return;
      texture = source.clone();
      generator = new T.PMREMGenerator(renderer);
      const lighting = generator.fromEquirectangular(texture);
      const light = isDark ? moonLight : dawnLight;
      light.value = lighting.texture;
      dawnLight.value ??= lighting.texture;
      moonLight.value ??= lighting.texture;
      return lighting;
    } catch (error) {
      if (!disposed) console.warn("Sky lighting unavailable", error);
    } finally {
      generator?.dispose();
      texture?.dispose();
    }
  }

  function lightingFor(isDark: boolean) {
    let pending = cache.get(isDark);
    if (!pending) {
      pending = load(isDark);
      cache.set(isDark, pending);
      void pending.then((light) => {
        if (!light) cache.delete(isDark);
      });
    }

    return pending;
  }

  async function select(isDark: boolean) {
    if (disposed) return;
    requested = isDark;
    const lighting = await lightingFor(isDark);
    if (disposed) return;
    if (requested !== isDark) return;

    if (lighting) {
      scene.environment = lighting.texture;
    }
    cycle.setDark(isDark);
  }

  // Three.js는 그림자를 만드는 태양광을 보조광보다 먼저 정렬한다.
  const terrainLights = T.ShaderChunk.lights_fragment_begin
    .replace(
      "directionalLight = directionalLights[ i ];",
      `
      directionalLight = directionalLights[ i ];
      directionalLight.color *= UNROLLED_LOOP_INDEX == 0 ? daylight : 1.0 - terrainNight;
      directionalLight.color += moonColor * (UNROLLED_LOOP_INDEX == 0 ? 0.34 : 0.21) * moonlight;
      directionalLight.color += alpenglowColor * alpenglow
        * (UNROLLED_LOOP_INDEX == 0 ? 1.35 : 0.58);`,
    )
    .replace(/getDirectionalLightInfo\([\s\S]*?(?=RE_Direct\()/, (sun) => sun + ridgeBacklight)
    .replace(
      "getHemisphereLightIrradiance(",
      "mix(2.3, 0.55, terrainNight) * getHemisphereLightIrradiance(",
    );

  function bind(material: T.MeshStandardMaterial, height: number) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        dawnLight,
        moonLight,
        moonColor,
        alpenglowColor,
        ...twilightUniforms,
        terrainHeight: { value: Math.max(height, 0.001) },
        sunDirection: { value: lightDirection },
      });
      // 모든 지형 조각의 높이 기준은 월드 좌표의 y=0이다.
      shader.vertexShader = `uniform float terrainHeight;
        uniform vec3 sunDirection;
        varying vec2 terrainExposure;
        ${shader.vertexShader}`.replace(
        "#include <project_vertex>",
        `
          #include <project_vertex>
          vec3 slope = transformNormalByInverseViewMatrix(normalize(transformedNormal), viewMatrix);
          terrainExposure.x = (modelMatrix * vec4(transformed, 1.0)).y / terrainHeight;
          terrainExposure.y = dot(slope, sunDirection);`,
      );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <envmap_physical_pars_fragment>",
          `
          ${twilightClock}
          varying vec2 terrainExposure;
          uniform vec3 moonColor, alpenglowColor;
          uniform samplerCube dawnLight, moonLight;
          float terrainNight;
          vec3 terrainTint;
          vec4 skyLight(vec3 direction, float lod) {
            vec3 light = vec3(0.0);
            if (terrainNight < 1.0)
              light += textureLod(dawnLight, direction, lod).rgb * 0.51 * (1.0 - terrainNight);
            if (terrainNight > 0.0)
              light += textureLod(moonLight, direction, lod).rgb * vec3(0.09, 0.11, 0.14) * terrainNight;
            return vec4(light * terrainTint, 1.0);
          }
          ${T.ShaderChunk.envmap_physical_pars_fragment.replaceAll("textureLod( envMap,", "skyLight(")}`,
        )
        .replace(
          "#include <lights_fragment_begin>",
          `
          ${terrainLighting}
          ${terrainLights}`,
        );
    };
  }

  return {
    async prepare() {
      await Promise.all([lightingFor(!dark), select(dark)]);
    },
    select,
    bind,
    attach,
    get animating() {
      return cycle.animating;
    },
    get progress() {
      return progress.value;
    },
    update(now: number, motion: boolean, camera: T.Camera) {
      dome.position.copy(camera.position);
      viewportWidth.value = Math.max(1, renderer.domElement.width);
      sweep.value = cycle.sweep;
      progress.value = cycle.advance(now, motion);
      // 태양이 산 너머로 지고 달이 반대편에서 올라온다. 지형의 그림자 기준은 고정한다.
      const angle = Math.PI * progress.value;
      diskDirection.setFromSphericalCoords(
        1,
        zenithAngle + T.MathUtils.degToRad(19) * Math.sin(angle),
        azimuth + T.MathUtils.degToRad(6) * Math.sin(2 * angle),
      );
      return T.MathUtils.smoothstep(progress.value, 0.08, 0.98);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.environment = null;
      dawnLight.value = moonLight.value = null;
      dome.removeFromParent();
      dome.clear();
      for (const material of skyMaterials) material.dispose();
      skyMaterials.clear();
      for (const texture of wrappedClouds.values()) texture.dispose();
      wrappedClouds.clear();
      for (const pending of cache.values()) {
        void pending.then((light) => light?.dispose());
      }
      cache.clear();
    },
  };
}
