import { get } from "svelte/store";
import * as T from "three";
import type { Preload } from "#lib/bootstrap/preload.ts";
import { transitioning } from "#lib/effects/liquid-transition/transition-state.ts";
import { extendedFov } from "#lib/effects/renderer/viewport.ts";
import { theme } from "#lib/theme.ts";
import { createRing } from "./ring.ts";
import { createTerrain, type TerrainInstance } from "./model.ts";
import { createSky, lightDirection } from "./sky.ts";

const introDuration = 2400;
const baseFov = 48;

export function createLandscape(
  renderer: T.WebGLRenderer,
  viewport: HTMLCanvasElement,
  preload: Preload,
  invalidate: () => void,
  isRevealed: () => boolean,
) {
  const compactScreen = matchMedia("(any-pointer: coarse), (max-width: 768px)").matches;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const useMobileTerrain = compactScreen || renderer.capabilities.maxTextureSize < 8192;

  const playIntro = !isRevealed();
  let introStart: number | undefined;
  let logoRect: DOMRectReadOnly | undefined;
  let ready = false;
  let disposed = false;
  let error = "";
  let unsubscribe: (() => void) | undefined;

  const scene = new T.Scene();
  scene.background = new T.Color(
    getComputedStyle(document.documentElement).getPropertyValue("--hero-background").trim(),
  );

  const camera = new T.PerspectiveCamera(baseFov, 1, 0.1, 4000);
  const valley = new T.Vector3(22, 5.6, -33);
  const target = new T.Vector3(1, 12, 50);
  const viewOffset = new T.Vector3();
  const right = new T.Vector3();
  const pointer = new T.Vector2();
  const smoothedPointer = new T.Vector2();

  const sunlight = new T.DirectionalLight(0xffd4ac, 1.7);
  const slopeFill = new T.DirectionalLight(0xffd4ac, 0.62);
  const fallback = new T.HemisphereLight();
  sunlight.position.copy(lightDirection).multiplyScalar(150);
  sunlight.castShadow = true;
  // 역광으로 어두워지는 산비탈에 오른쪽에서 빛을 보탠다.
  slopeFill.position.setFromSphericalCoords(1, Math.PI / 2, T.MathUtils.degToRad(-135));
  scene.add(sunlight, slopeFill, fallback);

  const shadow = sunlight.shadow;
  const shadowWidth = compactScreen ? 1024 : 2048;
  shadow.camera = new T.OrthographicCamera(-120, 120, 56, -30, 1, 300);
  shadow.mapSize.set(shadowWidth, shadowWidth / 2);
  shadow.normalBias = 0.065;
  shadow.bias = -0.00008;
  shadow.autoUpdate = false;

  let terrainModel: TerrainInstance | undefined;
  const initialDark = get(theme).dark;
  const lease = preload.leaseHero(useMobileTerrain);
  const { sky, ring } = (() => {
    let sky: ReturnType<typeof createSky> | undefined;
    try {
      sky = createSky(scene, renderer, initialDark, lease.lighting);
      return { sky, ring: createRing(invalidate, lease.surface) };
    } catch (cause) {
      sky?.dispose();
      lease.release();
      throw cause;
    }
  })();

  async function loadSkybox() {
    try {
      const source = await lease.skybox;
      if (disposed) return;
      sky.attach(normalize(source.clone(), 1800));
    } catch (cause) {
      if (!disposed) {
        console.warn("Skybox unavailable", cause);
      }
    }
  }

  async function loadTerrain() {
    try {
      const source = await lease.terrain;
      if (disposed) return;
      const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      terrainModel = createTerrain(source, anisotropy);
      const terrain = normalize(terrainModel.root, 180);
      const box = new T.Box3().setFromObject(terrain);
      terrain.position.y -= box.min.y;
      const height = box.max.y - box.min.y;
      for (const material of terrainModel.materials) sky.bind(material, height);

      scene.add(terrain);
      shadow.needsUpdate = true;
    } catch {
      if (!disposed) {
        error = "Terrain could not be loaded.";
      }
    }
  }

  // Terrain failure reaches the renderer on draw; a new attempt can retry its source.
  async function prepare() {
    await Promise.all([sky.prepare(), loadSkybox(), loadTerrain()]);

    if (disposed) return;
    if (error) {
      invalidate();
      return;
    }

    let current = initialDark;
    unsubscribe = theme.subscribe(({ dark }) => {
      if (current === dark) return;
      current = dark;
      void sky.select(dark).finally(invalidate);
    });
    ready = true;
    invalidate();
  }

  function handlePointerMove(event: PointerEvent) {
    if (
      reducedMotion.matches ||
      !document.querySelector("[data-ring]") ||
      get(transitioning) ||
      !isRevealed()
    )
      return;

    invalidate();
    pointer.set((event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1);
  }

  function handleBlur() {
    pointer.set(0, 0);
    invalidate();
  }

  function resize(width: number, height: number, extra: number) {
    if (!width || !height) return;

    const visible = height - 2 * extra;
    const logicalAspect = width / visible;
    camera.aspect = width / height;

    const portrait = 1 - T.MathUtils.smoothstep(logicalAspect, 0.55, 1.55);
    target.x = 1 - 6 * portrait;

    viewOffset.subVectors(valley, target);
    right.set(viewOffset.z, 0, -viewOffset.x).normalize();

    const maxVerticalFov = 2 * Math.atan(0.85 / logicalAspect);
    const fov = Math.min(baseFov + 8 * portrait, T.MathUtils.radToDeg(maxVerticalFov));
    camera.fov = extendedFov(fov, visible, height);
    camera.updateProjectionMatrix();
    sky.orient(viewOffset, right);
  }

  function updateCamera(now: number, motion: boolean) {
    camera.position.copy(valley);
    if (isRevealed() && introStart === undefined) {
      introStart = now;
      if (logoRect && !document.querySelector("#initial-loader[data-ring-intro]"))
        logoRect = undefined;
    }
    if (motion && playIntro) {
      const elapsed = now - (introStart ?? now);
      const remaining = Math.max(0, 1 - elapsed / introDuration) ** 3;
      camera.position.z -= 3 * remaining;
      camera.position.y += remaining;
    }

    camera.position.addScaledVector(right, smoothedPointer.x * 1.4);
    camera.position.y += smoothedPointer.y * 0.65;
    camera.lookAt(target);
  }

  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("blur", handleBlur);
  void prepare().catch((cause) => {
    if (disposed) return;
    error = String(cause);
    invalidate();
  });
  let lastWidth = 0;
  let lastHeight = 0;
  let lastExtra = 0;
  return {
    get introProgress() {
      return ring.ready ? ring.introProgress : undefined;
    },
    get night() {
      return sky.progress;
    },
    draw(now: number, deltaTime: number, host: Element, extra = 0) {
      if (error) {
        throw Error(error);
      }
      if (!ready) return "waiting";

      const { clientWidth, clientHeight } = viewport;
      if (clientWidth !== lastWidth || clientHeight !== lastHeight || extra !== lastExtra) {
        resize(clientWidth, clientHeight, extra);
        if (logoRect && isRevealed()) {
          const rect = host.getBoundingClientRect();
          const { width, height } = logoRect;
          logoRect = new DOMRect(
            rect.left + (rect.width - width) / 2,
            rect.top + (rect.height - height) / 2,
            width,
            height,
          );
        }
        lastWidth = clientWidth;
        lastHeight = clientHeight;
        lastExtra = extra;
      }

      const motion = !reducedMotion.matches;
      const interactive = motion && isRevealed() && !get(transitioning);
      if (interactive) {
        const amount = 1 - Math.pow(0.955, deltaTime / 16.67);
        smoothedPointer.lerp(pointer, amount);
      } else {
        pointer.set(0, 0);
        smoothedPointer.set(0, 0);
      }

      updateCamera(now, motion);
      const night = sky.update(now, motion, camera);
      fallback.intensity = scene.environment ? 0 : 1;
      renderer.render(scene, camera);

      if (!motion) logoRect = undefined;
      else if (playIntro && introStart === undefined && ring.ready) {
        const logo = document.querySelector<SVGSVGElement>(
          "#initial-loader:not([hidden]) svg.logo",
        );
        const matrix = logo?.getScreenCTM();
        logoRect = undefined;
        if (logo && matrix) {
          // Nested SVG bounds cover the path, not its full viewBox.
          const { x, y, width, height } = logo.viewBox.baseVal;
          const start = new DOMPoint(x, y).matrixTransform(matrix);
          const end = new DOMPoint(x + width, y + height).matrixTransform(matrix);
          if (end.x > start.x && end.y > start.y) {
            logoRect = new DOMRect(start.x, start.y, end.x - start.x, end.y - start.y);
          }
          const css = getComputedStyle(logo);
          ring.ink.setStyle(css.color).convertLinearToSRGB();
          ring.background
            .setStyle(css.getPropertyValue("--background").trim())
            .convertLinearToSRGB();
        }
      }
      const elapsed = now - (introStart ?? now);
      const ringReady = ring.render(
        host,
        viewport,
        renderer,
        smoothedPointer,
        night,
        logoRect,
        elapsed,
      );
      if (!ringReady) return "waiting";
      if (!motion) return "idle";

      const introPlaying =
        playIntro && (introStart === undefined || now - introStart < introDuration);
      const pointerMoving = smoothedPointer.distanceToSquared(pointer) > 1e-7;
      return introPlaying || pointerMoving || sky.animating ? "moving" : "idle";
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe?.();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("blur", handleBlur);
      sky.dispose();
      terrainModel?.dispose();
      terrainModel = undefined;
      shadow.dispose();
      ring.dispose();
      lease.release();
    },
  };
}

function normalize(root: T.Object3D, span: number) {
  const box = new T.Box3().setFromObject(root);
  const center = box.getCenter(new T.Vector3());
  const size = box.getSize(new T.Vector3());

  const group = new T.Group();
  group.add(root);
  root.position.sub(center);
  group.scale.setScalar(span / Math.max(size.x, size.y, size.z));

  return group;
}
