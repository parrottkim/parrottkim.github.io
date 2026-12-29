<script lang="ts">
  import Lenis from "lenis";
  import { prefersReducedMotion } from "svelte/motion";
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { stripLocale } from "#lib/locale.ts";
  import { cancelEffectsFrame, requestMotionFrame } from "../frame.ts";
  import { onNavigate } from "$app/navigation";
  import { onMount, type Snippet } from "svelte";
  import { getPreload } from "#lib/bootstrap/preload.ts";
  import type { TransitionSettings } from "./config.ts";
  import { resolveTransition } from "./direction.ts";
  import { createPageRenderer } from "./page-renderer.ts";

  let {
    children,
    onPresent,
    revealed,
    ...settings
  }: TransitionSettings & {
    children: Snippet;
    onPresent: () => void;
    revealed: boolean;
  } = $props();
  let content: HTMLDivElement;
  let host: HTMLDivElement;
  let scrollport: HTMLDivElement;
  let scrollContent: HTMLDivElement;
  let lenis: Lenis | undefined;
  const language = getLanguage();
  const hero = $derived(stripLocale(language.pathname()) === "/");

  $effect(() => {
    if (prefersReducedMotion.current) return;

    const scroll = new Lenis({
      wrapper: scrollport,
      content: scrollContent,
      autoRaf: false,
      smoothWheel: true,
      syncTouch: false,
      virtualScroll: () => !hero,
    });
    lenis = scroll;

    // 캔버스가 글자 위치를 읽기 전에 스크롤을 먼저 갱신한다.
    function advance(time: number) {
      scroll.raf(time);
      frame = requestMotionFrame(advance);
    }
    let frame = requestMotionFrame(advance);

    return () => {
      cancelEffectsFrame(frame);
      scroll.destroy();
      lenis = undefined;
    };
  });

  const preload = getPreload();
  let pageRenderer: ReturnType<typeof createPageRenderer> | undefined;
  onMount(() => {
    const renderer = createPageRenderer(
      { content, host },
      () => settings,
      preload,
      onPresent,
      () => revealed,
    );
    pageRenderer = renderer;
    return () => {
      pageRenderer = undefined;
      renderer.dispose();
    };
  });
  onNavigate((nav) => {
    if (!nav.to || nav.willUnload) return;
    const from = nav.from ? language.pathname(nav.from.url) : "/";
    const to = language.pathname(nav.to.url);
    if (from === to) return;
    const transition = pageRenderer?.navigate(
      resolveTransition(from, to, nav.type === "popstate" ? nav.delta : undefined),
    );
    if (!transition) return;
    // 새 이동이 기존 이동을 대체하면 SvelteKit은 complete를 거부한다.
    void nav.complete.catch(transition.cancel);
    return () =>
      transition.commit(() => {
        lenis?.reset();
        scrollport.scrollTop = 0;
        lenis?.resize();
      });
  });
</script>

<div class="scene-output" bind:this={host} aria-hidden="true" inert hidden></div>
<div class="content" bind:this={content}>
  <div class="scrollport" data-scrollport data-hero={hero ? "" : undefined} bind:this={scrollport}>
    <div class="scroll-content" bind:this={scrollContent}>
      {@render children()}
    </div>
  </div>
</div>

<style>
  .scene-output:global([data-extended]) {
    position: absolute;
    bottom: auto;
    z-index: 0;
  }

  .scene-output {
    position: fixed;
    inset: 0;
    pointer-events: none;
  }

  .scene-output :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }

  .content {
    position: relative;
    display: flow-root;
    width: 100%;
    min-height: var(--page-height);
    padding-top: var(--scene-overscan, 0px);
  }

  .scrollport {
    height: 100dvh;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: none;
    touch-action: pan-y pinch-zoom;
    scrollbar-width: none;
  }

  .scrollport[data-hero] {
    overflow: hidden;
    touch-action: pinch-zoom;
  }

  .scroll-content {
    display: flow-root;
    min-height: 100%;
  }

  .content:global([data-painted]) :global([data-scene]),
  .content:global([data-painted]) :global(.liquid-button) {
    background: transparent !important;
  }

  .content:global([data-painted]) :global(img[data-scene-image]) {
    opacity: 0;
  }

  .content:global([data-painted]) :global([data-scene-text]) {
    -webkit-text-fill-color: transparent;
  }

  .content:global([data-painted]) :global([data-scene-text]::selection) {
    -webkit-text-fill-color: var(--selection-foreground);
  }
</style>
