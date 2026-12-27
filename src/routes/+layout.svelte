<script lang="ts">
  import "./app.css";
  import { theme, toggleTheme } from "#lib/theme.ts";
  import { onMount, tick } from "svelte";
  import InitialLoader from "#lib/bootstrap/InitialLoader.svelte";
  import { createPreload, setPreload } from "#lib/bootstrap/preload.ts";
  import { initializeLiquidGL } from "#lib/effects/liquid-gl/index.ts";
  import { LiquidTransition } from "#lib/effects/liquid-transition/index.ts";
  import type { Snippet } from "svelte";
  import Background from "#lib/components/layout/Background.svelte";
  import ConstructionNotice from "#lib/components/layout/ConstructionNotice.svelte";
  import Navigation from "#lib/components/layout/Navigation.svelte";
  import Header from "#lib/components/layout/Header.svelte";

  import { getLanguage, initializeLanguage } from "#lib/i18n.svelte.ts";
  import Metadata from "#lib/components/layout/Metadata.svelte";

  import NavigationIcon from "#lib/components/layout/NavigationIcon.svelte";

  initializeLanguage();
  const language = getLanguage();
  const preload = createPreload();
  setPreload(preload);

  let loading = $state(true);
  let mounted = $state(false);
  let progress = $state(0);

  onMount(() => {
    mounted = true;
    let disposed = false;
    let frame = 0;
    let destroyGlass: (() => void) | undefined;

    function reveal() {
      clearTimeout(deadline);
      cancelAnimationFrame(frame);
      if (preload.revealed) return;
      preload.reveal();
      loading = false;
    }

    // Bound the entire startup, including image decoding, GPU setup and paint.
    const deadline = setTimeout(() => {
      console.warn(
        "Portfolio startup timed out. Continuing with available resources.",
      );
      reveal();
    }, 15_000);

    async function start() {
      await tick();
      if (disposed) return;
      const pageAssets = preload.register();
      const images = Array.from(document.images).filter(
        (image) => image.loading !== "lazy" && image.src,
      );
      void Promise.allSettled([
        document.fonts.ready,
        ...images.map(async (image) => image.decode()),
      ]).then(() => pageAssets());
      await preload.wait((fraction) => {
        progress = Math.round(fraction * 90);
      });
      if (disposed) return;
      destroyGlass = initializeLiquidGL(() => {
        if (disposed || preload.revealed) return;
        progress = 100;
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(reveal);
        });
      });
    }

    if (document.getElementById("initial-loader")?.hidden) reveal();
    void start().catch((cause) => {
      console.warn("Portfolio startup failed", cause);
      reveal();
    });
    return () => {
      disposed = true;
      reveal();
      destroyGlass?.();
    };
  });
  let { children }: { children: Snippet } = $props();
</script>

<Metadata />

<div class="site-controls" data-transition-persistent>
  <ConstructionNotice />
  <div class="toolbar" inert={mounted && loading}>
    <Header />
    <button
      class="theme-toggle"
      data-liquid-gl
      type="button"
      aria-label={$theme.dark ? language.t("light") : language.t("dark")}
      onclick={toggleTheme}
    >
      <NavigationIcon name={$theme.dark ? "sun" : "moon"} />
    </button>
  </div>
  <div class="dock" inert={mounted && loading}>
    <Navigation />
  </div>
</div>

<LiquidTransition mode="lens" backend="Auto" background={$theme.background}>
  <Background />

  <div inert={mounted && loading} aria-busy={mounted && loading}>
    {@render children()}
  </div>
</LiquidTransition>

{#if loading}
  <InitialLoader {progress} {mounted} />
{/if}

<style>
  .site-controls {
    position: fixed;
    inset: 0;
    z-index: 10000;
    pointer-events: none;
  }

  .theme-toggle {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: var(--navigation-height);
    aspect-ratio: 1;
    border-radius: 50%;
    background-color: var(--glass-button-fill) !important;
    color: var(--glass-button-label);
    cursor: pointer;
  }

  .theme-toggle::before {
    content: "";
    position: absolute;
    inset: 4px;
    border-radius: inherit;
    background: currentColor;
    opacity: 0;
    pointer-events: none;
  }

  @media (hover: hover) {
    .theme-toggle:hover::before {
      opacity: 0.06;
    }
  }

  .theme-toggle:active::before {
    opacity: 0.14;
  }

  .dock {
    position: absolute;
    inset: auto 0 var(--navigation-bottom);
    display: flex;
    justify-content: center;
  }

  .toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin: 24px var(--page-gutter) 0;
  }

  @media (max-width: 520px) {
    .toolbar {
      margin: 16px 12px 0;
      gap: 8px;
    }
  }
</style>
