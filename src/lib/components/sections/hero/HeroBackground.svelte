<script lang="ts">
  import { onMount } from "svelte";
  import { asset } from "$app/paths";
  import * as T from "three";
  import { theme } from "#lib/theme.ts";
  import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
  import { get } from "svelte/store";
  import { createSky, lightDirection } from "./sky.ts";
  import { getPreload } from "#lib/bootstrap/preload.ts";
  import { transitioning } from "#lib/effects/liquid-transition/states.ts";

  const preload = getPreload();
  const playIntro = !preload.revealed;
  let firstFrame = $state(true);
  const reportLandscape = preload.register(9);
  let host: HTMLDivElement;
  let {
    onFrame,
  }: {
    onFrame: (
      renderer: T.WebGLRenderer,
      pointer: T.Vector2,
      night: number,
    ) => boolean | undefined;
  } = $props();

  let ready = false,
    error = "";

  onMount(() => {
    let renderer: T.WebGLRenderer;
    let observer: ResizeObserver;
    let frame: number;
    let disposed = false;
    let start = 0;

    // Scene

    const scene = new T.Scene();

    // Lighting

    const sunlight = new T.DirectionalLight();
    const slopeFill = new T.DirectionalLight();
    const fallback = new T.HemisphereLight();
    let sky: ReturnType<typeof createSky> | undefined;
    let unsubscribe: (() => void) | undefined;
    const dayColor = new T.Color(0xffd4ac);
    const moonColor = new T.Color(0xb2cfff);
    scene.background = new T.Color(
      getComputedStyle(host).getPropertyValue("--hero-background").trim(),
    );

    const updateLighting = (night: number) => {
      sunlight.color.lerpColors(dayColor, moonColor, night);
      // Compensate for the higher sun so the snowfield keeps its exposure.
      sunlight.intensity = T.MathUtils.lerp(1.7, 0.37, night);
      slopeFill.color.copy(sunlight.color);
      slopeFill.intensity = T.MathUtils.lerp(0.62, 0.14, night);
      scene.environmentIntensity = T.MathUtils.lerp(0.55, 0.105, night);
      fallback.intensity = scene.environment
        ? 0
        : T.MathUtils.lerp(2.3, 0.55, night);
    };

    const shadow = sunlight.shadow;

    // Camera

    const camera = new T.PerspectiveCamera(48, 1, 0.1, 4000);

    const valley = new T.Vector3(22, 5.6, -33),
      target = new T.Vector3(1, 12, 50),
      viewOffset = new T.Vector3(),
      right = new T.Vector3();

    // Pointer

    const pointerOrigin = new T.Vector2(),
      pointer = new T.Vector2(),
      smooth = new T.Vector2();

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");

    // Models

    const loader = new GLTFLoader();

    // Renderer

    const initializeRenderer = () => {
      renderer = new T.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });

      renderer.setClearColor(0x000000, 0);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFShadowMap;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.toneMapping = T.NeutralToneMapping;
      renderer.outputColorSpace = T.SRGBColorSpace;

      host.appendChild(renderer.domElement);
    };

    // Lighting

    const initializeLighting = () => {
      sunlight.position.copy(lightDirection).multiplyScalar(150);
      // Grazing bounce from camera right reaches the backlit mountain faces.
      slopeFill.position.setFromSphericalCoords(
        1,
        Math.PI / 2,
        T.MathUtils.degToRad(-135),
      );
      sunlight.castShadow = true;

      shadow.camera = new T.OrthographicCamera(-120, 120, 56, -30, 1, 300);

      shadow.mapSize.set(2048, 1024);
      shadow.normalBias = 0.065;
      shadow.bias = -0.00008;
      shadow.autoUpdate = false;

      scene.add(sunlight, slopeFill, fallback);
    };

    // Resource Management

    const release = (root: T.Object3D) => {
      const resources = new Set<T.BufferGeometry | T.Material | T.Texture>();

      root.traverse((object) => {
        if (
          !(
            object instanceof T.Mesh ||
            object instanceof T.Line ||
            object instanceof T.Points
          )
        )
          return;

        resources.add(object.geometry);
        if (object.material instanceof T.ShaderMaterial) {
          for (const uniform of Object.values(object.material.uniforms)) {
            if (uniform.value instanceof T.Texture)
              resources.add(uniform.value);
          }
        }

        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];

        for (const material of materials) {
          resources.add(material);

          for (const value of Object.values(material)) {
            if (value instanceof T.Texture) {
              resources.add(value);
            }
          }
        }
      });

      resources.forEach((resource) => resource.dispose());
    };

    // Model Loader

    const load = () =>
      loader.loadAsync(asset("models/terrain.glb"), (e) => {
        if (!disposed && e.total)
          reportLandscape(Math.min(0.85, (e.loaded / e.total) * 0.85));
      });

    // Model Normalization

    const normalize = (root: T.Object3D, span: number) => {
      const box = new T.Box3().setFromObject(root),
        center = box.getCenter(new T.Vector3()),
        size = box.getSize(new T.Vector3());

      const group = new T.Group();

      group.add(root);
      root.position.sub(center);

      group.scale.setScalar(span / Math.max(size.x, size.y, size.z));

      return group;
    };

    const loadSkybox = async () => {
      try {
        const model = await loader.loadAsync(asset("models/skybox.glb"));
        if (disposed) {
          release(model.scene);
          return;
        }
        sky?.attach(normalize(model.scene, 1800));
      } catch (cause) {
        if (!disposed) console.warn("Skybox unavailable", cause);
      }
    };

    // Terrain

    const loadTerrain = async () => {
      try {
        const g = await load();

        if (disposed) {
          release(g.scene);
          return;
        }

        const anisotropy = Math.min(
          8,
          renderer.capabilities.getMaxAnisotropy(),
        );

        g.scene.traverse((mesh) => {
          if (!(mesh instanceof T.Mesh)) return;

          const material = mesh.material;

          if (!(material instanceof T.MeshStandardMaterial)) return;

          sky?.bind(material);
          if (material.map) {
            material.map.anisotropy = anisotropy;
          }

          if (material.normalMap) {
            material.normalMap.anisotropy = anisotropy;
          }

          mesh.castShadow = true;
          mesh.receiveShadow = true;
        });

        const terrain = normalize(g.scene, 180);

        scene.add(terrain);

        const box = new T.Box3().setFromObject(terrain);

        terrain.position.y -= box.min.y;

        shadow.needsUpdate = true;
      } catch {
        if (!disposed) {
          error = "Terrain could not be loaded.";
        }
      }
    };

    // Landscape

    const initializeLandscape = async () => {
      ready = false;

      initializeLighting();

      const initialDark = get(theme).dark;
      sky = createSky(scene, renderer, initialDark);
      await Promise.all([sky.select(initialDark), loadSkybox(), loadTerrain()]);

      if (disposed || error) {
        firstFrame = false;
        reportLandscape();
        return;
      }

      let current = initialDark;
      unsubscribe = theme.subscribe(({ dark }) => {
        if (current === dark) return;
        current = dark;
        void sky?.select(dark);
      });
      ready = true;
    };

    // Pointer Events

    const move = (e: PointerEvent) => {
      if ($transitioning || !preload.revealed) return;

      pointer.set(
        (e.clientX / innerWidth) * 2 - 1,
        (e.clientY / innerHeight) * 2 - 1,
      );
    };

    const reset = () => pointer.set(0, 0);

    const initializePointer = () => {
      window.addEventListener("pointermove", move);
      window.addEventListener("blur", reset);
    };

    // Resize

    const resize = () => {
      if (!renderer) return;

      const w = host.clientWidth,
        h = host.clientHeight;

      if (!w || !h) return;

      camera.aspect = w / h;

      const portrait = 1 - T.MathUtils.smoothstep(camera.aspect, 0.55, 1.55);

      target.x = 1 - 6 * portrait;

      viewOffset.subVectors(valley, target);

      right.set(viewOffset.z, 0, -viewOffset.x).normalize();

      const maxVerticalFov = 2 * Math.atan(0.85 / camera.aspect);

      camera.fov = Math.min(
        48 + 8 * portrait,
        T.MathUtils.radToDeg(maxVerticalFov),
      );

      camera.updateProjectionMatrix();
      sky?.orient(viewOffset, right);

      renderer.setSize(w, h);
    };

    const initializeResize = () => {
      observer = new ResizeObserver(resize);
      observer.observe(host);

      resize();
    };

    // Camera Animation

    const updateCamera = (now: number, motion: boolean) => {
      if (ready && preload.revealed && !start) start = now;
      const t =
        motion && playIntro
          ? start
            ? Math.min(1, (now - start) / 2400)
            : 0
          : 1;

      const ease = 1 - Math.pow(1 - t, 3);

      camera.position.copy(valley);

      // Intro
      camera.position.z -= 3 * (1 - ease);
      camera.position.y += 1 - ease;

      // Parallax
      if (motion) {
        camera.position.addScaledVector(right, smooth.x * 1.4);

        camera.position.y += smooth.y * 0.65;
      }

      camera.lookAt(target);
    };

    // Render Loop

    const lastPosition = new T.Vector3();
    let lastSky: number | undefined;
    const backgroundFrame = new Event("liquid-background-frame", {
      bubbles: true,
    });

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);

      const motion = !reduced.matches;

      const interactive = motion && preload.revealed && !$transitioning;

      if (interactive) {
        smooth.lerp(pointer, 0.045);
      } else {
        pointer.set(0, 0);
        smooth.set(0, 0);
      }

      updateCamera(now, motion);

      const night = sky?.update(now, motion, camera) ?? 0;

      updateLighting(night);
      renderer.render(scene, camera);

      if (ready) {
        const rendered = onFrame(
          renderer,
          interactive ? smooth : pointerOrigin,
          night,
        );

        if (
          rendered &&
          (firstFrame ||
            lastSky !== sky?.progress ||
            lastPosition.distanceToSquared(camera.position) > 1e-8)
        ) {
          lastPosition.copy(camera.position);
          lastSky = sky?.progress;

          renderer.domElement.dispatchEvent(backgroundFrame);
        }

        if (firstFrame && rendered) {
          firstFrame = false;
          reportLandscape();
        }
      }
    };

    // Initialize

    const initialize = () => {
      // Renderer
      initializeRenderer();

      // Landscape
      void initializeLandscape().catch((cause) => {
        if (disposed) return;
        console.error("Landscape initialization failed", cause);
        error = "Landscape could not be loaded.";
        firstFrame = false;
        reportLandscape();
      });

      // Pointer
      initializePointer();

      // Resize
      initializeResize();

      // Render Loop
      frame = requestAnimationFrame(tick);
    };

    // Cleanup

    const cleanup = () => {
      disposed = true;
      reportLandscape();

      unsubscribe?.();
      cancelAnimationFrame(frame);
      observer?.disconnect();

      window.removeEventListener("pointermove", move);
      window.removeEventListener("blur", reset);

      release(scene);

      shadow.dispose();
      sky?.dispose();

      renderer?.dispose();
      renderer?.domElement.remove();
    };

    // Entry Point

    try {
      initialize();
    } catch {
      error = "3D rendering is unavailable on this device.";
      firstFrame = false;
      cleanup();
      return;
    }

    return cleanup;
  });
</script>

<div
  class="scene"
  bind:this={host}
  aria-hidden="true"
  data-transition-loading={firstFrame ? "" : undefined}
></div>

<style>
  .scene {
    position: absolute;
    inset: 0;
    background: transparent;
  }

  .scene :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
