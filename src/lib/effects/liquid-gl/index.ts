import {
  attachTransitionBackground,
  hasTransitionFrame,
  isTransitionRenderer,
} from "./persistent.js";
import { transitioning } from "../liquid-transition/states.js";
import { requestEffectsFrame, cancelEffectsFrame } from "../core/frame.js";
import { theme } from "#lib/theme.ts";
import { createLiveBackgrounds } from "./live-background.ts";
import liquidGL, { type Lens } from "liquid-gl";

export const options = {
  target:
    "[data-liquid-gl], .liquid-button, .liquid-header, .liquid-navigation",
  snapshot: "body",
  engine: "auto",
  resolution: 2,
  reveal: "none",
} as const;

const buttonOptions = {
  bevelDepth: 0.052,
  bevelWidth: 0.211,
  frost: 0,
  shadow: true,
  specular: true,
} as const;

export function initializeLiquidGL(onReady: () => void) {
  const lenses = new Map<HTMLElement, Lens>();
  const backgrounds = createLiveBackgrounds(
    (renderer) =>
      hasTransitionFrame() &&
      isTransitionRenderer(renderer),
  );
  const pending = new Set<HTMLElement>();
  const adapters = new Map<NonNullable<Lens["renderer"]>, () => void>();
  const targets = `:is(${options.target}):not(.transition-host *, [data-liquid-ignore], [data-liquid-ignore] *)`;
  let initializing = true;
  let syncing = false;
  let frame = 0;
  let refresh = false;
  const timeout = setTimeout(() => {
    for (const element of pending) {
      element.removeAttribute("data-glass-loading");
      lenses.get(element)?.destroy();
      lenses.delete(element);
    }
    pending.clear();
    finish();
  }, 8000);

  function finish() {
    if (!initializing || syncing || pending.size) return;
    initializing = false;
    clearTimeout(timeout);
    onReady();
  }

  function sync() {
    frame = 0;
    syncing = true;
    for (const [element, lens] of lenses) {
      if (element.isConnected && element.matches(targets)) continue;
      lenses.delete(element);
      pending.delete(element);
      element.removeAttribute("data-glass-loading");
      lens.destroy();
    }
    for (const element of document.querySelectorAll<HTMLElement>(targets)) {
      if (lenses.has(element)) continue;
      if (
        element
          .closest("[data-transition-frame]")
          ?.querySelector("[data-transition-loading]")
      )
        continue;
      element.setAttribute("data-liquid-pending", "");
      element.setAttribute("data-glass-loading", "");
      if (initializing) pending.add(element);
      try {
        const result = liquidGL({
          ...options,
          ...(element.matches(".liquid-button") ? buttonOptions : {}),
          target: "[data-liquid-pending]",
          on: {
            init() {
              element.removeAttribute("data-glass-loading");
              pending.delete(element);
              finish();
            },
          },
        });
        const lens = Array.isArray(result) ? result[0] : result;
        if (lens?.renderer?.canvas)
          lens.renderer.canvas.dataset.transitionGlass = "";
        if (lens) lenses.set(element, lens);
        if (!lens?.renderer) {
          element.removeAttribute("data-glass-loading");
          pending.delete(element);
        }
      } catch (error) {
        element.removeAttribute("data-glass-loading");
        pending.delete(element);
        console.warn("liquidGL initialization failed", error);
      } finally {
        element.removeAttribute("data-liquid-pending");
      }
    }
    const renderers = new Set(
      Array.from(lenses.values(), (lens) => lens.renderer),
    );
    const persistentRenderers = new Set([...lenses.entries()]
      .filter(([element]) => !!element.closest("[data-transition-persistent]"))
      .map(([, lens]) => lens.renderer));
    for (const [renderer, detach] of adapters) {
      if (!persistentRenderers.has(renderer)) {
        detach();
        adapters.delete(renderer);
      }
    }
    for (const renderer of persistentRenderers) {
      if (renderer && !adapters.has(renderer))
        adapters.set(renderer, attachTransitionBackground(renderer, true));
    }
    backgrounds.sync(renderers, targets);
    syncing = false;
    finish();
    if (refresh) {
      refresh = false;
      for (const renderer of renderers) {
        void renderer?.captureSnapshot()?.catch((error) => {
          console.warn("Liquid snapshot refresh failed", error);
        });
      }
    }
  }

  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      if (
        change.attributeName !== "data-liquid-ignore" &&
        change.target instanceof Element &&
        change.target.closest("[data-liquid-ignore]")
      )
        continue;
      if (change.type === "attributes") {
        const element = change.target as HTMLElement;
        if (
          change.attributeName === "data-transition-loading" ||
          change.attributeName === "data-liquid-ignore" ||
          element instanceof HTMLCanvasElement
        ) {
          refresh = true;
        } else if (!lenses.has(element) && !element.matches(targets)) continue;
      } else {
        if (
          ![...change.addedNodes, ...change.removedNodes].some(
            (node) =>
              node instanceof Element &&
              !node.hasAttribute("data-liquid-ignore"),
          )
        )
          continue;
        refresh = true;
      }
      if (!frame) frame = requestEffectsFrame(sync);
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributeFilter: [
      "class",
      "data-liquid-gl",
      "data-transition-loading",
      "data-liquid-ignore",
    ],
  });
  // Refresh after the scene has rendered its new lighting.
  let themeFrame = 0;
  const unsubscribe = theme.subscribe(() => {
    if (!lenses.size) return;
    cancelEffectsFrame(themeFrame);
    themeFrame = requestEffectsFrame(() => {
      refresh = true;
      if (!frame) frame = requestEffectsFrame(sync);
    });
  });
  let wasTransitioning = false;
  const unsubscribeTransition = transitioning.subscribe((active) => {
    if (wasTransitioning && !active) {
      refresh = true;
      if (!frame) frame = requestEffectsFrame(sync);
    }
    wasTransitioning = active;
  });
  frame = requestEffectsFrame(sync);
  return () => {
    unsubscribeTransition();
    backgrounds.destroy();
    for (const detach of adapters.values()) detach();
    adapters.clear();
    unsubscribe();
    cancelEffectsFrame(themeFrame);
    initializing = false;
    clearTimeout(timeout);
    observer.disconnect();
    cancelEffectsFrame(frame);
    for (const [element, lens] of lenses) {
      element.removeAttribute("data-glass-loading");
      lens.destroy();
    }
    lenses.clear();
    pending.clear();
  };
}
