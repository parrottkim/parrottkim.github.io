<script lang="ts">
  import "./app.css";
  import { theme } from "#lib/theme.ts";
  import { onMount, tick } from "svelte";
  import InitialLoader from "#lib/bootstrap/InitialLoader.svelte";
  import { createPreload, setPreload } from "#lib/bootstrap/preload.ts";
  import { initializeLiquidGL } from "#lib/effects/liquid-gl/index.ts";
  import {
    LiquidTransition,
  } from "#lib/effects/liquid-transition/index.ts";
  import type { Snippet } from "svelte";
  import Background from "#lib/components/layout/Background.svelte";
  import ConstructionNotice from "#lib/components/layout/ConstructionNotice.svelte";
  import Navigation from "#lib/components/layout/Navigation.svelte";
  import Header from "#lib/components/layout/Header.svelte";

  const preload = createPreload();
  setPreload(preload);

  let loading = $state(true);
  let progress = $state(0);

  onMount(() => {
    let disposed = false;
    let frame = 0;
    let destroyGlass: (() => void) | undefined;

    async function start() {
      await tick();
      if (disposed) return;
      const pageAssets = preload.register();
      const images = Array.from(document.images).filter(
        (image) => image.loading !== "lazy" && image.src,
      );
      void Promise.allSettled([
        document.fonts.ready,
        ...images.map((image) => image.decode()),
      ]).then(() => pageAssets());
      await preload.wait((fraction) => {
        progress = Math.round(fraction * 90);
      });
      if (disposed) return;
      destroyGlass = initializeLiquidGL(() => {
        progress = 100;
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            preload.reveal();
            loading = false;
          });
        });
      });
    }

    void start();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      destroyGlass?.();
    };
  });
  let { children }: { children: Snippet } = $props();
</script>

<svelte:head>
  <title>HYUNJIN KIM: SOFTWARE DEVELOPER</title><meta
    name="description"
    content="Explore the landscape of Dartmoor."
  />
</svelte:head>

<div class="site-top" data-transition-persistent>
  <ConstructionNotice />
  <div class="toolbar" inert={loading}>
    <Header />
    <Navigation />
  </div>
</div>

<LiquidTransition mode="lens" backend="Auto" background={$theme.background}>
  <Background />

  <div inert={loading} aria-busy={loading}>
    {@render children()}
  </div>
</LiquidTransition>

{#if loading}
  <InitialLoader {progress} />
{/if}

<style>
  .site-top {
    position: fixed;
    inset: 0 0 auto;
    z-index: 10000;
    pointer-events: none;
  }

  .toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin: 24px var(--page-gutter) 0;
  }

  @media (max-width: 520px) {
    .toolbar { margin: 16px 12px 0; gap: 8px; }
  }
</style>
