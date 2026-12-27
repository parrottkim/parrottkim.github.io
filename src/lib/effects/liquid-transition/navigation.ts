import { resolveTransition } from "./direction.js";
import { onNavigate } from "$app/navigation";
import { onMount, tick } from "svelte";
import { capturePage, viewportMatches } from "./capture.js";
import type { TransitionPlayer, TransitionSettings } from "./controller.js";
import { publishTransitionFrame, clearTransitionFrame } from "../liquid-gl/persistent.js";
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
    player?.stop();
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
      nav.from?.url.pathname ?? "/",
      nav.to.url.pathname,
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
      const bounds = el.host.getBoundingClientRect();
      const backgroundColor = settings().background ?? getComputedStyle(document.body).backgroundColor;
      const cover = document.createElement("canvas");
      cover.width = outgoing.width;
      cover.height = outgoing.height;
      cover.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
      const ctx = cover.getContext("2d");
      if (!ctx) throw new Error("Canvas 2D unavailable");
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, cover.width, cover.height);
      if (backdrop) ctx.drawImage(backdrop, 0, 0, cover.width, cover.height);
      ctx.drawImage(outgoing, 0, 0);
      el.cover.replaceChildren(cover);
      el.cover.style.visibility = "visible";
      el.gpu.style.visibility = "hidden";
      el.host.style.visibility = "visible";
      function publish(canvas: HTMLCanvasElement) {
        try { publishTransitionFrame([{ canvas, rect: bounds }]); }
        catch (error) { console.warn("Liquid glass frame skipped", error); }
      }
      publish(cover);
      const composite = document.createElement("canvas");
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
          background: backgroundColor,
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
            // Keep the original visible renderer independent of the glass adapter.
            try {
              if (composite.width !== plain.width) composite.width = plain.width;
              if (composite.height !== plain.height) composite.height = plain.height;
              const ctx = composite.getContext("2d");
              if (!ctx) return;
              ctx.globalAlpha = 1;
              ctx.clearRect(0, 0, composite.width, composite.height);
              ctx.drawImage(plain, 0, 0);
              if (opacity > 0) {
                ctx.globalAlpha = opacity;
                ctx.drawImage(glass, 0, 0, composite.width, composite.height);
                ctx.globalAlpha = 1;
              }
              publish(composite);
            } catch (error) {
              console.warn("Liquid glass composition skipped", error);
            }
          },
          onFinish: finish,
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
