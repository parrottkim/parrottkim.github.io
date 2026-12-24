import { resolveTransition } from "./direction.js";
import { onNavigate } from "$app/navigation";
import { onMount, tick } from "svelte";
import { capturePage, viewportMatches } from "./capture.js";
import { handoffMs } from "./config.js";
import type { TransitionPlayer, TransitionSettings } from "./controller.js";
import { publishTransitionFrame, clearTransitionFrame, transitionSampleHeight } from "../liquid-gl/persistent.js";
import { requestEffectsFrame, cancelEffectsFrame } from "../core/frame.js";
import { setTransitioning } from "./states.js";

type Elements = {
  content: HTMLElement;
  host: HTMLElement;
  cover: HTMLElement;
  gpu: HTMLElement;
};

export function registerNavigation(
  elements: () => Elements,
  settings: () => TransitionSettings,
) {
  let generation = 0;
  let player: TransitionPlayer | undefined;
  let warming: Promise<TransitionPlayer | undefined> | undefined;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: Elements | undefined;
  let handoff: Animation | undefined;
  let handoffFrame = 0;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function prepare() {
    return (warming ??= import("./controller.js")
      .then(({ createTransition }) => {
        if (disposed) return;
        player = createTransition(elements().gpu, {
          ...settings(),
          paint() {},
        });
        return player;
      })
      .catch((error) => {
        warming = undefined;
        console.warn("Liquid renderer initialization failed", error);
        return undefined;
      }));
  }

  function stop() {
    generation++;
    clearTimeout(timer);
    handoff?.cancel();
    handoff = undefined;
    player?.stop();
    cancelEffectsFrame(handoffFrame);
    handoffFrame = 0;
    clearTransitionFrame();

    if (current) {
      current.host.style.visibility = "hidden";
      current.gpu.style.visibility = "hidden";
      current.cover.style.visibility = "hidden";
      current.cover.replaceChildren();
      current = undefined;
    }

    setTransitioning(false);
  }

  onMount(() => {
    if (!reduced()) void prepare();
    return () => {
      disposed = true;
      stop();
      player?.destroy();
    };
  });

  onNavigate(async (nav) => {
    stop();
    if (
      !nav.to ||
      nav.willUnload ||
      reduced() ||
      (nav.from?.url.pathname === nav.to.url.pathname &&
        nav.from?.url.search === nav.to.url.search)
    )
      return;
    const el = elements();
    if (!el.content || !el.host || !viewportMatches(el.content, el.host))
      return;
    const route = resolveTransition(
      nav.from?.route.id ?? nav.from?.url.pathname ?? "/",
      nav.to.route.id ?? nav.to.url.pathname,
      nav.type === "popstate" ? nav.delta : undefined,
    );
    const token = generation;
    const width = el.host.clientWidth,
      height = el.host.clientHeight;
    const theme = document.documentElement.dataset.theme;
    const valid = () =>
      token === generation &&
      theme === document.documentElement.dataset.theme &&
      width === el.host.clientWidth &&
      height === el.host.clientHeight;
    const finish = () => {
      if (token === generation) stop();
    };
    const skip = (error: unknown) => {
      if (token !== generation) return;
      console.warn("Liquid transition skipped", error);
      finish();
    };

    setTransitioning(true);

    try {
      // Freeze the layout once. The cover and the refraction pass share this layer.
      const background = el.content.querySelector<HTMLCanvasElement>(
        "canvas[data-page-background]",
      );
      let backdrop: HTMLCanvasElement | undefined;
      if (background?.width && background.height) {
        backdrop = document.createElement("canvas");
        backdrop.width = background.width;
        backdrop.height = background.height;
        backdrop.style.cssText =
          "position:absolute;inset:0;width:100%;height:100%";
        const ctx = backdrop.getContext("2d");
        if (!ctx) throw new Error("Canvas 2D unavailable");
        ctx.drawImage(background, 0, 0);
      }
      const capture = () => capturePage(el.content, el.host, !!backdrop);
      const [outgoing, transition] = await Promise.all([capture(), prepare()]);
      if (!transition || !valid()) return finish();

      current = el;
      if (backdrop) {
        outgoing.style.position = "relative";
        el.cover.replaceChildren(backdrop, outgoing);
      } else el.cover.replaceChildren(outgoing);
      el.cover.style.visibility = "visible";
      el.gpu.style.visibility = "hidden";
      el.host.style.visibility = "visible";
      const bounds = el.host.getBoundingClientRect();
      const sampleHeight = transitionSampleHeight(bounds.top, bounds.height);
      const composite = document.createElement("canvas");
      const W = composite.width = outgoing.width;
      const H = composite.height = Math.max(1, Math.ceil(outgoing.height * sampleHeight / bounds.height));
      const crop = new DOMRect(bounds.left, bounds.top, bounds.width, bounds.height * H / outgoing.height);
      const context = composite.getContext("2d");
      if (!context) return finish();
      const ctx = context;
      const backgroundColor = settings().background ?? getComputedStyle(document.body).backgroundColor;
      function base() {
        ctx.globalAlpha = 1;
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, W, H);
      }
      function drawTop(layer: HTMLCanvasElement) {
        if (!layer.width || !layer.height) return;
        ctx.drawImage(layer, 0, 0, layer.width, layer.height * H / outgoing.height, 0, 0, W, H);
      }
      function publish() { publishTransitionFrame(composite, crop); }
      if (sampleHeight) {
        base();
        if (backdrop) drawTop(backdrop);
        drawTop(outgoing);
        publish();
      }
      let covered = true;
      timer = setTimeout(finish, 10000);

      async function playIncoming(renderer: TransitionPlayer) {
        await tick();
        if (!valid()) return finish();
        const incoming = await capture();
        if (
          !valid() ||
          incoming.width !== outgoing.width ||
          incoming.height !== outgoing.height
        )
          return finish();
        const config = settings();
        renderer.play(route.mode ?? config.mode ?? "lens", {
          grid: false,
          ...config,
          reverse: route.reverse,
          pages: { incoming, outgoing, backdrop },
          paint(ctx, next, w, h) {
            ctx.drawImage(next ? incoming : outgoing, 0, 0, w, h);
          },
          onFrame({ plain, glass, opacity }) {
            if (!valid()) return finish();
            if (covered) {
              el.gpu.style.visibility = "visible";
              el.cover.style.visibility = "hidden";
              covered = false;
            }
            if (!sampleHeight) return;
            drawTop(plain);
            if (opacity > 0) {
              ctx.globalAlpha = opacity;
              drawTop(glass);
              ctx.globalAlpha = 1;
            }
            publish();
          },
          onFinish() {
            if (!valid() || reduced() || config.duration === 0) return finish();
            // Blend the final rendered frame directly into the mounted page.
            handoff = el.host.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: handoffMs,
              easing: "ease-out",
              fill: "forwards",
            });
            handoff.finished.then(finish, finish);
            if (!sampleHeight) return;
            const last = document.createElement("canvas");
            last.width = W; last.height = H;
            last.getContext("2d")?.drawImage(composite, 0, 0);
            function blend() {
              if (!valid() || !handoff) return finish();
              base();
              if (backdrop) drawTop(backdrop);
              drawTop(incoming);
              ctx.globalAlpha = Number(getComputedStyle(el.host).opacity);
              ctx.drawImage(last, 0, 0);
              ctx.globalAlpha = 1;
              publish();
              handoffFrame = requestEffectsFrame(blend);
            }
            handoffFrame = requestEffectsFrame(blend);
          },
          onError: skip,
        });
      }
      return () => {
        void playIncoming(transition).catch(skip);
      };
    } catch (error) {
      skip(error);
    }
  });
}
