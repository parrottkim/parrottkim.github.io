<script lang="ts">
  import { resolve } from "$app/paths";
  import { navigating, page } from "$app/state";
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { cancelEffectsFrame, requestEffectsFrame } from "#lib/effects/core/frame.ts";
  import { navigationItems, navigationIndex } from "#lib/navigation.ts";
  import { theme, toggleTheme } from "#lib/theme.ts";
  import NavigationIcon from "./NavigationIcon.svelte";
  import { stepNavigation, stepSelection } from "./navigation-motion.ts";

  const path = $derived(page.route.id ?? page.url.pathname);
  const expanded = $derived(path !== "/");
  const active = $derived(navigationIndex(path));
  const selected = $derived(navigationIndex(navigating.to?.route.id ?? path));
  let links: HTMLDivElement;
  let indicator: HTMLSpanElement;
  let center = { position: 0, velocity: 0 };
  let size = { position: 0, velocity: 0 };
  let previous = -1;
  let menu = $state<DOMRectReadOnly>();
  let position = $state(untrack(() => Number(expanded)));
  let velocity = 0;
  const moving = $derived(position !== Number(expanded));
  const reveal = $derived(Math.min(1, Math.max(0, (position - 0.28) / 0.65)));

  $effect(() => {
    if (!menu) return;
    const index = selected;
    const item = links.querySelectorAll("a")[index];
    if (!item || !expanded) {
      previous = -1;
      indicator.hidden = true;
      return;
    }

    // Measure in local coordinates, independent of the outer glass animation.
    const x = item.offsetLeft + item.offsetWidth / 2;
    const width = item.offsetWidth - (item.classList.contains("home") ? 8 : 2);
    const instant = prefersReducedMotion.current || previous < 0 || previous === index;
    previous = index;
    indicator.hidden = false;
    let last = performance.now();
    let frame = 0;
    function advance(now: number) {
      const dt = Math.max(0, now - last) / 1000;
      last = now;
      center = stepSelection(center.position, center.velocity, x, dt);
      size = stepSelection(size.position, size.velocity, width, dt);
      const stretch = Math.min(0.22, Math.abs(center.velocity) / 5600);
      indicator.style.width = size.position + "px";
      indicator.style.transform = `translateX(${center.position - size.position / 2}px) scale(${1 + stretch}, ${1 - stretch * 0.36})`;
      if (center.position !== x || size.position !== width || center.velocity || size.velocity) {
        frame = requestEffectsFrame(advance);
      }
    }
    if (instant) {
      center = { position: x, velocity: 0 };
      size = { position: width, velocity: 0 };
    }
    advance(last);
    return () => cancelEffectsFrame(frame);
  });

  $effect(() => {
    const open = expanded;
    const target = Number(open);
    if (prefersReducedMotion.current) {
      position = target;
      velocity = 0;
      return;
    }
    if (untrack(() => position) === target && !velocity) return;
    let last = performance.now();
    function advance(now: number) {
      const dt = Math.max(0, now - last) / 1000;
      last = now;
      ({ position, velocity } = stepNavigation(position, velocity, open, dt));
      if (position !== target || velocity) frame = requestEffectsFrame(advance);
    }
    let frame = requestEffectsFrame(advance);
    return () => cancelEffectsFrame(frame);
  });
</script>

<nav class="liquid-navigation" aria-label="Main" data-expanded={expanded}>
  <div
    class="reveal"
    data-moving={moving}
    inert={!expanded || reveal < 0.9}
    style:width={menu ? Math.max(0, position * menu.width) + "px" : expanded ? "max-content" : "0px"}
    style:opacity={reveal * reveal * (3 - 2 * reveal)}
    style:--scale={0.89 + 0.11 * reveal}
  >
    <div class="links" bind:this={links} bind:contentRect={menu}>
      <span bind:this={indicator} class="selection" aria-hidden="true" hidden></span>
      {#each navigationItems as item, index (item.href)}
        <a
          href={resolve(item.href)}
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
  <button
    type="button"
    aria-label={$theme.dark ? "라이트 모드로 전환" : "다크 모드로 전환"}
    onclick={toggleTheme}
  >
    <NavigationIcon name={$theme.dark ? "sun" : "moon"} />
  </button>
</nav>

<style>
  .liquid-navigation {
    --size: 48px;
    position: relative;
    display: flex;
    align-items: center;
    width: max-content;
    min-width: var(--size);
    height: var(--size);
    border-radius: calc(var(--size) / 2);
    color: var(--glass-button-label);
    background-color: var(--glass-button-fill) !important;
    pointer-events: auto !important;
  }

  /* The lens measures the actual box. Only its contents are scaled. */
  .reveal {
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
    border-radius: 999px 0 0 999px;
  }

  .reveal[data-moving="true"] {
    display: flex;
    justify-content: flex-end;
    overflow: clip;
  }

  .links {
    position: relative;
    display: flex;
    flex: none;
    width: max-content;
    height: var(--size);
    align-items: center;
    transform-origin: right center;
    transform: scale(var(--scale));
  }

  .selection {
    position: absolute;
    inset: 4px auto 4px 0;
    pointer-events: none;
    border-radius: 999px;
    background: color-mix(in srgb, currentColor 11%, transparent);
    box-shadow: inset 0 1px 1px rgb(255 255 255 / 22%);
  }

  .links::after {
    content: "";
    height: 18px;
    width: 1px;
    background: currentColor;
    opacity: .2;
    margin-left: 4px;
  }

  a, button {
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    height: var(--size);
    min-width: 44px;
    border-radius: 999px;
    cursor: pointer;
  }

  a {
    padding-inline: clamp(6px, 1.7vw, 16px);
    font-size: clamp(13px, 2vw, 15px);
    line-height: 1;
    font-weight: 550;
    letter-spacing: -.02em;
  }

  .home, button {
    width: var(--size);
    aspect-ratio: 1;
    padding: 0;
  }

  :is(a, button)::before {
    content: "";
    position: absolute;
    inset: 4px 1px;
    background: currentColor;
    border-radius: inherit;
    opacity: 0;
    transition: opacity 160ms ease-out;
  }

  :is(.home, button)::before { inset: 4px; }
  @media (hover: hover) {
    :is(a:not([aria-current]), button):hover::before { opacity: .06; }
  }
  :is(a, button):active::before { opacity: .16; }
  :is(a, button):focus-visible { outline: 2px solid currentColor; outline-offset: -4px; }

  @media (max-width: 360px) {
    a { padding-inline: 3px; font-size: 12px; }
    .links::after { margin-left: 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    :is(a, button)::before { transition: none; }
  }
</style>
