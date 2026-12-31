import type { Preload } from "#lib/bootstrap/preload.ts";
import { cancelEffectsFrame, requestEffectsFrame } from "../frame.ts";
import type { Backend } from "../renderer/backends/types.ts";
import { webgl } from "../renderer/backends/webgl.ts";
import { webgpu } from "../renderer/backends/webgpu.ts";
import { RenderGraph } from "../renderer/graph.ts";
import { createSceneHost, type RenderSize, type SceneElements } from "../renderer/viewport.ts";
import { controlSelector, surfaceParams } from "../renderer/materials/params.ts";
import { PageScene } from "../renderer/scenes/page-scene.ts";
import { destinationReveal, durations, type TransitionSettings } from "./config.ts";
import type { TransitionDirection } from "./direction.ts";
import { calculateTransitionScene } from "./motion/transition-scene.ts";
import { setTransitionPhase } from "./transition-state.ts";

type Navigation = {
  committed: boolean;
  motion?: TransitionDirection & { elapsed?: number; seed: number };
};
type RendererAttempt = {
  kind: "WebGPU" | "WebGL2";
  canvas: HTMLCanvasElement;
  listeners: AbortController;
  lost: boolean;
  backend?: Backend;
  scene?: PageScene;
};

export function createPageRenderer(
  elements: SceneElements,
  settings: () => TransitionSettings,
  preload: Preload,
  onPresent: (output: "presented" | "fallback") => void,
  isRevealed: () => boolean,
) {
  const { content, host } = elements;
  const graph = new RenderGraph();
  const viewport = createSceneHost(elements);
  let attempt: RendererAttempt | undefined;
  let navigation: Navigation | undefined;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const coarsePointer = matchMedia("(pointer: coarse)");
  const preference = settings().backend;

  let size: RenderSize | undefined;
  let frameRequestId = 0;
  let lastFrameTime: number | undefined;
  let sceneElapsedTime = 0;
  let idle = false;
  let disposed = false;
  const listeners = new AbortController();

  function queueFrame() {
    if (!disposed && attempt?.scene && !document.hidden && !frameRequestId) {
      frameRequestId = requestEffectsFrame(render);
    }
  }

  function requestRender() {
    idle = false;
    queueFrame();
  }

  function refreshLayout() {
    attempt?.scene?.reflow();
    requestRender();
  }

  function stopMotion() {
    if (navigation?.committed) navigation = undefined;
    else if (navigation) navigation.motion = undefined;
    setTransitionPhase("idle");
    content.inert = false;
  }

  function unpaint() {
    stopMotion();
    delete content.dataset.ringReady;
    content.removeAttribute("data-painted");
    host.style.visibility = "hidden";
  }

  function stopFrames() {
    cancelEffectsFrame(frameRequestId);
    frameRequestId = 0;
    lastFrameTime = undefined;
  }

  function releaseResources(current: RendererAttempt) {
    stopFrames();
    const { scene, backend } = current;
    current.scene = current.backend = undefined;
    size = undefined;
    for (const resource of [scene, backend]) {
      try {
        resource?.dispose();
      } catch (error) {
        console.warn("Renderer cleanup failed", error);
      }
    }
  }

  function releaseAttempt() {
    const current = attempt;
    attempt = undefined;
    if (!current) return;
    current.listeners.abort();
    current.canvas.remove();
    releaseResources(current);
  }

  function fallback() {
    unpaint();
    host.hidden = true;
    viewport.reset();
    onPresent("fallback");
  }

  function rendererFailed(current: RendererAttempt, cause: unknown, contextLost = false) {
    if (disposed || attempt !== current || current.lost) return;
    console.warn("Renderer failed", cause);
    if (current.kind === "WebGPU") {
      void initializeRenderer("WebGL2");
      return;
    }
    fallback();
    if (contextLost) {
      // Keep only this canvas's restoration listener while HTML is visible.
      current.lost = true;
      releaseResources(current);
    } else {
      listeners.abort();
      releaseAttempt();
    }
  }

  async function initializeRenderer(kind: RendererAttempt["kind"]) {
    unpaint();
    releaseAttempt();
    const canvas = document.createElement("canvas");
    const current: RendererAttempt = {
      kind,
      canvas,
      listeners: new AbortController(),
      lost: false,
    };
    attempt = current;
    const { signal } = current.listeners;

    if (kind === "WebGL2") {
      canvas.addEventListener(
        "webglcontextlost",
        (event) => {
          event.preventDefault();
          rendererFailed(current, event, true);
        },
        { signal },
      );
      canvas.addEventListener(
        "webglcontextrestored",
        () => {
          if (attempt === current && current.lost) void initializeRenderer("WebGL2");
        },
        { signal },
      );
    }

    try {
      const backend =
        kind === "WebGPU"
          ? await webgpu(canvas, (error) => rendererFailed(current, error), signal)
          : webgl(canvas);
      if (attempt !== current || current.lost) {
        backend.dispose();
        return;
      }
      current.backend = backend;
      current.scene = new PageScene(
        backend,
        preload,
        () => {
          if (attempt === current && current.scene) requestRender();
        },
        isRevealed,
      );
      canvas.dataset.backend = kind;
      host.replaceChildren(canvas);
      host.hidden = false;
      viewport.resize(coarsePointer.matches);
      requestRender();
    } catch (error) {
      rendererFailed(current, error);
    }
  }

  function advanceTransition(deltaTime: number, frame: RenderSize) {
    const motion = navigation?.motion;
    if (!motion) return;
    const config = settings();
    const mode = motion.mode ?? config.mode ?? "lens";
    const duration = config.duration ?? durations[mode];

    motion.elapsed = motion.elapsed === undefined ? 0 : motion.elapsed + deltaTime;
    if (reducedMotion.matches || motion.elapsed >= duration) {
      stopMotion();
      return;
    }

    const progress = motion.elapsed / duration;
    const leavingHome = mode === "converge" && !motion.reverse;
    const revealAt = leavingHome ? destinationReveal.leavingHome : destinationReveal.normal;
    setTransitionPhase(progress >= revealAt ? "destination" : "source");
    return calculateTransitionScene(frame.width, frame.height, mode, progress, {
      visibleHeight: frame.height - 2 * frame.extra,
      collapseStyle: config.collapseStyle,
      reverse: motion.reverse,
      seed: motion.seed,
    });
  }

  function render(now: number) {
    frameRequestId = 0;
    const current = attempt;
    const backend = current?.backend;
    const scene = current?.scene;
    if (!current || !backend || !scene || document.hidden) return;

    // Chromium can change DPR without a resize event.
    const dpr = window.devicePixelRatio || 1;
    if (idle && size?.dpr === dpr) {
      queueFrame();
      return;
    }
    idle = false;

    try {
      viewport.sync();
      const width = host.clientWidth;
      const height = host.clientHeight;
      const extra = viewport.extra;
      if (!width || !height) {
        unpaint();
        lastFrameTime = undefined;
        return;
      }
      if (
        !size ||
        width !== size.width ||
        height !== size.height ||
        dpr !== size.dpr ||
        extra !== size.extra
      ) {
        unpaint();
        backend.resize(Math.round(width * dpr), Math.round(height * dpr));
        scene.reflow();
        size = { width, height, dpr, extra };
      }

      const root = content.querySelector("[data-scene]");
      if (!root) {
        scene.deactivate();
        unpaint();
        lastFrameTime = undefined;
        onPresent("fallback");
        return;
      }

      const deltaTime =
        lastFrameTime === undefined ? 16.67 : Math.min(100, Math.max(0, now - lastFrameTime));
      lastFrameTime = now;
      sceneElapsedTime += deltaTime;
      const sceneFrame = {
        ...size,
        now: sceneElapsedTime,
        deltaTime,
        reduced: reducedMotion.matches,
      };
      if (reducedMotion.matches && navigation?.motion) stopMotion();

      const pending = navigation?.motion && !navigation.committed;
      const state = pending ? "waiting" : scene.render(root, graph.next, sceneFrame);
      const waiting = state === "waiting";
      if (waiting && !navigation?.motion) {
        unpaint();
        lastFrameTime = undefined;
        return;
      }

      const motion = waiting ? undefined : advanceTransition(deltaTime, sceneFrame);
      const controls = surfaceParams(
        document.documentElement,
        sceneFrame,
        "controls",
        scene.theme.night,
      );
      scene.revealLenses(controls);
      graph.present(backend, controls, dpr, motion, waiting);
      if (attempt !== current || current.lost) return;

      if (!waiting && !navigation && scene.ringReady) content.dataset.ringReady = "";
      else delete content.dataset.ringReady;

      if (!content.hasAttribute("data-painted")) {
        host.style.visibility = "visible";
        content.dataset.painted = "";
        onPresent("presented");
      }

      if (state !== "moving" && !motion) {
        lastFrameTime = undefined;
        idle = true;
      }
      queueFrame();
    } catch (error) {
      const contextLost =
        current.kind === "WebGL2" && Boolean(current.canvas.getContext("webgl2")?.isContextLost());
      rendererFailed(current, error, contextLost);
    }
  }

  function navigate(direction: TransitionDirection) {
    if (disposed) return;
    const current: Navigation = { committed: false };
    navigation = current;
    if (content.hasAttribute("data-painted") && !reducedMotion.matches) {
      graph.freeze();
      current.motion = { ...direction, seed: Math.random() };
      content.inert = true;
      setTransitionPhase("source");
    } else {
      stopMotion();
    }

    return {
      cancel() {
        if (navigation !== current || current.committed) return;
        stopMotion();
        navigation = undefined;
        refreshLayout();
      },
      commit(resetScroll: () => void) {
        if (navigation !== current || current.committed) return;
        current.committed = true;
        resetScroll();
        if (!current.motion) navigation = undefined;
        refreshLayout();
      },
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    listeners.abort();
    navigation = undefined;
    releaseAttempt();
    unpaint();
    viewport.reset();
    host.hidden = true;
  }

  if (preference === "HTML") {
    fallback();
    return { dispose, navigate };
  }

  const { signal } = listeners;

  function handleResize() {
    if (attempt?.scene) viewport.resize(coarsePointer.matches);
    refreshLayout();
  }

  function handleImageChange(event: Event) {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;
    if (!image.hasAttribute("data-scene-image")) return;

    refreshLayout();
  }

  function handleScroll(event: Event) {
    const target = event.target;
    if (!(target instanceof Element) || !target.hasAttribute("data-scrollport")) {
      refreshLayout();
      return;
    }

    // 페이지 내부 스크롤은 글자와 이미지 위치를 다시 측정할 필요가 없다.
    attempt?.scene?.redraw();
    requestRender();
  }

  function handleGlassMotion(event: Event) {
    const isPageButton = (event as CustomEvent<boolean>).detail;
    if (isPageButton) {
      attempt?.scene?.redraw();
    }
    requestRender();
  }

  function handleVisibilityChange() {
    if (document.hidden) stopFrames();
    else refreshLayout();
  }

  function handleFontsLoaded() {
    attempt?.scene?.fontsChanged();
    requestRender();
  }

  window.addEventListener("resize", handleResize, { signal });
  window.addEventListener("scroll", requestRender, { signal });
  coarsePointer.addEventListener("change", handleResize, { signal });
  reducedMotion.addEventListener("change", refreshLayout, { signal });
  document.addEventListener("glassmotion", handleGlassMotion, { signal });
  document.addEventListener("visibilitychange", handleVisibilityChange, { signal });
  document.fonts.addEventListener("loadingdone", handleFontsLoaded, { signal });
  document.fonts.addEventListener("loadingerror", handleFontsLoaded, { signal });

  const capture = { capture: true, signal };
  content.addEventListener("load", handleImageChange, capture);
  content.addEventListener("error", handleImageChange, capture);
  content.addEventListener("scroll", handleScroll, capture);

  const sizeObserver = new ResizeObserver(refreshLayout);
  sizeObserver.observe(content);
  sizeObserver.observe(host);

  const controls = new ResizeObserver(requestRender);
  document
    .querySelectorAll(`${controlSelector},.dock,.top-controls`)
    .forEach((element) => controls.observe(element, { box: "border-box" }));

  const changeObserver = new MutationObserver((records) => {
    const themeChanged = records.some((record) => record.attributeName === "data-theme");
    if (themeChanged) {
      attempt?.scene?.theme.advance(0, reducedMotion.matches);
    }

    refreshLayout();
  });
  changeObserver.observe(content, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  changeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang", "data-theme"],
  });

  signal.addEventListener(
    "abort",
    () => {
      sizeObserver.disconnect();
      controls.disconnect();
      changeObserver.disconnect();
    },
    { once: true },
  );

  void initializeRenderer(preference !== "WebGL2" && navigator.gpu ? "WebGPU" : "WebGL2");
  return { dispose, navigate };
}
