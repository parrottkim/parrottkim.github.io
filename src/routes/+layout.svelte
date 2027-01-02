<script lang="ts">
  import { MoonIcon, SunIcon } from "heroicons-svelte/20/solid";
  import "./app.css";
  import { onMount, type Snippet } from "svelte";
  import { initializeLanguage } from "#lib/i18n.svelte.ts";
  import { stripLocale } from "#lib/locale.ts";
  import { theme, toggleTheme } from "#lib/theme.ts";
  import { createPreload, setPreload } from "#lib/bootstrap/preload.ts";
  import InitialLoader from "#lib/bootstrap/InitialLoader.svelte";
  import LiquidTransition from "#lib/effects/liquid-transition/LiquidTransition.svelte";
  import { press } from "#lib/effects/ui/press.ts";
  import Header from "#lib/components/Header.svelte";
  import Metadata from "#lib/components/Metadata.svelte";
  import Navigation from "#lib/components/Navigation.svelte";
  import ConstructionNotice from "#lib/components/ConstructionNotice.svelte";

  let { children }: { children: Snippet } = $props();

  const language = initializeLanguage();
  const home = $derived(stripLocale(language.pathname()) === "/");
  let loading = $state(true);
  const preload = createPreload();
  setPreload(preload);

  let ringIntro = $state(false);
  let mounted = $state(false);
  let resourcePercent = $state(0);
  let presented = $state(false);
  const progress = $derived(presented ? resourcePercent : Math.min(resourcePercent, 99));
  let loadingTimeout: ReturnType<typeof setTimeout>;

  function reveal() {
    clearTimeout(loadingTimeout);
    loading = false;
  }

  function clearIntro(event: AnimationEvent) {
    if (event.target === event.currentTarget) ringIntro = false;
  }

  function completeLoader() {
    const loader = document.getElementById("initial-loader");
    if (
      loading &&
      home &&
      loader &&
      !loader.hasAttribute("hidden") &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches &&
      document.querySelector(".content[data-painted][data-ring-ready]")
    ) {
      loader.dataset.ringIntro = "";
      ringIntro = true;
    }
    reveal();
  }

  onMount(() => {
    mounted = true;
    if (document.getElementById("initial-loader")?.hidden) reveal();
    else {
      loadingTimeout = setTimeout(() => {
        console.warn("Portfolio startup timed out. Continuing with available resources.");
        reveal();
      }, 15_000);
      void preload.preparePage(language.text.pages.about.interests.items, (percent) => {
        if (loading) resourcePercent = percent;
      });
    }

    return () => {
      clearTimeout(loadingTimeout);
      preload.dispose();
    };
  });
</script>

<Metadata />

<div class="site-controls" data-ring-intro={ringIntro ? "" : undefined}>
  <ConstructionNotice />
  <div class="top-controls" onanimationend={clearIntro}>
    <div class="toolbar" inert={mounted && loading}>
      <Header />
      <button
        {@attach press}
        class="theme-toggle"
        data-liquid-gl
        type="button"
        aria-label={$theme.dark ? language.text.light : language.text.dark}
        onclick={toggleTheme}
      >
        <span class="moon">
          <MoonIcon width="20" height="20" aria-hidden="true" />
        </span>
        <span class="sun">
          <SunIcon width="20" height="20" aria-hidden="true" />
        </span>
      </button>
    </div>
  </div>

  <div class="dock" inert={mounted && loading}>
    <Navigation />
  </div>
</div>

<LiquidTransition onPresent={() => (presented = true)} revealed={!loading}>
  <div role={home ? undefined : "main"} inert={mounted && loading} aria-busy={mounted && loading}>
    {@render children()}
  </div>
</LiquidTransition>

{#if loading}
  <InitialLoader {progress} {mounted} oncomplete={completeLoader} />
{/if}

<style>
  .site-controls {
    display: contents;
    pointer-events: none;
  }

  .site-controls[data-ring-intro] :is(.top-controls, .dock) {
    animation: reveal-controls 310ms ease-in-out;
  }

  @media (prefers-reduced-motion: reduce) {
    .site-controls[data-ring-intro] :is(.top-controls, .dock) {
      animation-duration: 0s;
    }
  }

  @keyframes reveal-controls {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  .top-controls {
    position: fixed;
    inset: 0 0 auto;
    z-index: 3;
    pointer-events: none;
  }

  .toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-top: 24px;
    padding-inline: var(--content-padding-inline);
    padding-top: env(safe-area-inset-top, 0px);
  }

  .theme-toggle {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: var(--navigation-height);
    aspect-ratio: 1;
    border-radius: 50%;
    color: var(--glass-button-label);
    cursor: pointer;
  }

  .theme-toggle span {
    grid-area: 1 / 1;
    display: grid;
    pointer-events: none;
  }

  .moon {
    opacity: calc(1 - var(--glass-icon));
  }
  .sun {
    opacity: var(--glass-icon);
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
    position: fixed;
    left: 50%;
    right: auto;
    bottom: var(--navigation-bottom);
    transform: translateX(-50%);
    width: max-content;
    max-width: 100%;
    z-index: 3;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }

  @media (max-width: 520px) {
    .toolbar {
      margin-top: 16px;
      gap: 8px;
    }
  }
</style>
