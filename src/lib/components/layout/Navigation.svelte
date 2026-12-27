<script lang="ts">
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { page, navigating } from "$app/state";
  import { transitioning } from "#lib/effects/liquid-transition/states.ts";
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";

  import {
    cancelEffectsFrame,
    requestEffectsFrame,
  } from "#lib/effects/core/frame.ts";

  import { navigationItems, navigationIndex } from "#lib/navigation.ts";

  import NavigationIcon from "./NavigationIcon.svelte";

  import {
    clamp01,
    smoothstep,
    stepNavigation,
    stepSelection,
    type MotionState,
  } from "./navigation-motion.ts";

  import { stripLocale } from "#lib/locale.ts";
  const language = getLanguage();
  const path = $derived(stripLocale(page.url.pathname));

  let visiblePath = $state(untrack(() => path));
  $effect(() => {
    if (!$transitioning) visiblePath = path;
  });
  const expanded = $derived(visiblePath !== "/");
  const active = $derived(navigationIndex(visiblePath));

  const selected = $derived(
    navigationIndex(
      stripLocale(navigating.to?.url.pathname ?? page.url.pathname),
    ),
  );

  let links: HTMLDivElement;
  let indicator: HTMLSpanElement;

  let menu = $state<ResizeObserverSize[]>([]);
  let viewport = $state<DOMRectReadOnly>();

  let position = $state(untrack(() => Number(expanded)));

  let velocity = 0;

  let center: MotionState = {
    position: 0,
    velocity: 0,
  };

  let size: MotionState = {
    position: 0,
    velocity: 0,
  };

  let previous = -1;

  const progress = $derived(clamp01(position));
  const opacity = $derived(smoothstep(progress / 0.85));

  const availableWidth = $derived(viewport?.width ?? Infinity);

  const intrinsicWidth = $derived(menu[0]?.inlineSize ?? 0);

  const menuWidth = $derived(Math.min(intrinsicWidth, availableWidth));

  const revealWidth = $derived(
    intrinsicWidth > 0
      ? `${progress * menuWidth}px`
      : expanded
        ? "max-content"
        : "0px",
  );

  // Shared animation lifecycle.
  function animate(update: (dt: number) => boolean) {
    let last = performance.now();
    let frame = 0;

    function advance(now: number) {
      const dt = Math.max(0, now - last) / 1000;
      last = now;

      if (update(dt)) {
        frame = requestEffectsFrame(advance);
      }
    }

    frame = requestEffectsFrame(advance);

    return () => cancelEffectsFrame(frame);
  }

  // Navigation expansion.
  $effect(() => {
    const open = expanded;
    const target = Number(open);

    if (prefersReducedMotion.current) {
      position = target;
      velocity = 0;
      return;
    }

    if (untrack(() => position) === target && velocity === 0) {
      return;
    }

    return animate((dt) => {
      const next = stepNavigation(position, velocity, open, dt);

      position = next.position;
      velocity = next.velocity;

      return position !== target || velocity !== 0;
    });
  });

  // Selection indicator.
  $effect(() => {
    if (!menu.length || !links || !indicator) return;

    const index = selected;
    const item = links.querySelectorAll("a")[index];

    if (!item || !expanded) {
      previous = -1;
      indicator.hidden = true;
      return;
    }

    const inset = item.classList.contains("home") ? 8 : 4;

    const targetCenter = item.offsetLeft + item.offsetWidth / 2;

    const targetWidth = Math.max(0, item.offsetWidth - inset);

    const instant =
      prefersReducedMotion.current || previous < 0 || previous === index;

    previous = index;
    indicator.hidden = false;

    function render() {
      const stretch = Math.min(0.12, Math.abs(center.velocity) / 7000);

      const width = Math.max(0, size.position);
      const x = center.position - width / 2;

      indicator.style.width = `${width}px`;

      indicator.style.transform =
        `translate3d(${x}px, 0, 0) ` +
        `scale(${1 + stretch}, ${1 - stretch * 0.3})`;
    }

    if (instant) {
      center = {
        position: targetCenter,
        velocity: 0,
      };

      size = {
        position: targetWidth,
        velocity: 0,
      };

      render();
      return;
    }

    render();

    return animate((dt) => {
      center = stepSelection(
        center.position,
        center.velocity,
        targetCenter,
        dt,
      );

      size = stepSelection(size.position, size.velocity, targetWidth, dt);

      render();

      return (
        center.position !== targetCenter ||
        size.position !== targetWidth ||
        center.velocity !== 0 ||
        size.velocity !== 0
      );
    });
  });
</script>

<div class="navigation-boundary">
  <div class="measurement" bind:contentRect={viewport} aria-hidden="true"></div>

  <nav
    class="liquid-navigation"
    aria-label="Main"
    inert={!expanded || progress < 0.85}
    data-liquid-ignore={!expanded && progress === 0 ? "" : undefined}
  >
    <div class="reveal" style:width={revealWidth} style:opacity>
      <div class="track">
        <div class="links" bind:this={links} bind:borderBoxSize={menu}>
          <span
            class="selection"
            bind:this={indicator}
            aria-hidden="true"
            hidden
          ></span>

          {#each navigationItems as item, index (item.href)}
            <a
              href={language.href(item.href)}
              class={{ home: item.href === "/" }}
              aria-label={item.href === "/" ? item.label : undefined}
              aria-current={index === active ? "page" : undefined}
            >
              {#if item.href === "/"}
                <NavigationIcon name="home" />
              {:else}
                {item.label}
              {/if}
            </a>
          {/each}
        </div>
      </div>
    </div>
  </nav>
</div>

<style>
  .navigation-boundary {
    --size: var(--navigation-height);
    --edge: 16px;

    position: relative;
    display: flex;
    justify-content: center;

    width: max-content;
    max-width: calc(100dvw - var(--edge) * 2);
    min-width: 0;
  }

  /* Measure available width independently of expansion. */
  .measurement {
    position: absolute;

    width: max(0px, calc(100dvw - var(--edge) * 2));

    height: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .liquid-navigation {
    position: relative;
    display: flex;
    align-items: center;

    box-sizing: border-box;

    width: max-content;
    max-width: 100%;
    min-width: 0;
    height: var(--size);

    border-radius: 999px;

    color: var(--glass-button-label);
    background-color: var(--glass-button-fill) !important;
    pointer-events: auto !important;
  }

  /* Keep layout and overflow identical throughout motion. */
  .reveal {
    flex: 0 1 auto;
    min-width: 0;

    max-width: calc(100dvw - var(--edge) * 2);

    height: var(--size);

    overflow-x: auto;
    overflow-y: hidden;

    scrollbar-width: none;
    overscroll-behavior-inline: contain;

    border-radius: 999px;
  }

  .reveal::-webkit-scrollbar {
    display: none;
  }

  .track {
    display: flex;
    align-items: center;
    justify-content: flex-start;

    width: 100%;
    height: var(--size);
  }

  /* Content remains at a fixed scale and vertical position. */
  .links {
    position: relative;

    display: flex;
    flex: none;
    align-items: center;

    box-sizing: border-box;

    width: max-content;
    height: var(--size);

    padding-inline: 3px;
    gap: 2px;
  }

  .selection {
    position: absolute;
    inset: 4px auto 4px 0;

    border-radius: 999px;
    pointer-events: none;

    background: color-mix(in srgb, currentColor 11%, transparent);

    box-shadow: inset 0 1px 1px rgb(255 255 255 / 22%);
  }

  a {
    position: relative;

    display: grid;
    flex: none;
    place-items: center;

    box-sizing: border-box;

    height: var(--size);
    min-width: 44px;

    margin: 0;
    padding: 0 18px;

    border: 0;
    border-radius: 999px;

    background: transparent;
    color: inherit;

    font: inherit;
    line-height: 1;

    cursor: pointer;
    -webkit-tap-highlight-color: transparent;

    font-size: 15px;
    font-weight: 550;
    letter-spacing: -0.015em;

    white-space: nowrap;
    text-decoration: none;
  }

  .home {
    width: var(--size);
    height: var(--size);

    padding: 0;
    aspect-ratio: 1;
  }

  a :global(svg) {
    display: block;
    flex-shrink: 0;
  }

  a::before {
    content: "";

    position: absolute;
    inset: 4px 2px;

    border-radius: inherit;

    background: currentColor;
    opacity: 0;
    pointer-events: none;

    transition: opacity 160ms ease-out;
  }

  .home::before {
    inset: 4px;
  }

  @media (hover: hover) {
    a:not([aria-current]):hover::before {
      opacity: 0.06;
    }
  }

  a:active::before {
    opacity: 0.14;
  }

  a:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -4px;
  }

  @media (prefers-reduced-motion: reduce) {
    a::before {
      transition: none;
    }
  }
</style>
