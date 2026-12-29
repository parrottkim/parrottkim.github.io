<script lang="ts">
  import { HomeIcon } from "heroicons-svelte/20/solid";
  import { navigating } from "$app/state";
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { cancelEffectsFrame, requestMotionFrame } from "#lib/effects/frame.ts";
  import { showDestination } from "#lib/effects/liquid-transition/transition-state.ts";
  import { springs, stepSpring, selectionShape } from "#lib/effects/ui/spring-motion.ts";
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { navigationItems, navigationIndex } from "#lib/navigation.ts";

  const language = getLanguage();
  const current = $derived(navigationIndex(language.pathname()));

  // 선택 표시는 클릭에 즉시 반응하고 메뉴는 페이지 전환 시점에 맞춰 열린다.
  const selected = $derived(
    navigating.to ? navigationIndex(language.pathname(navigating.to.url)) : current,
  );
  let active = $state(untrack(() => current));
  $effect(() => {
    if ($showDestination) {
      active = current;
    }
  });
  const expanded = $derived(active !== 0);

  let links: HTMLDivElement;
  let indicator: HTMLSpanElement;
  let menu = $state<ResizeObserverSize[]>([]);
  let expansion = $state.raw({ position: untrack(() => Number(expanded)), velocity: 0 });
  let selectionCenter = { position: 0, velocity: 0 };
  let selectionWidth = { position: 0, velocity: 0 };
  let previousIndex = -1;

  const revealThreshold = 0.85;
  const progress = $derived(Math.min(1, Math.max(0, expansion.position)));
  const fade = $derived(Math.min(1, progress / revealThreshold));
  const opacity = $derived(fade * fade * (3 - 2 * fade));
  const revealWidth = $derived.by(() => {
    const width = menu[0]?.inlineSize;
    if (!width) return expanded ? "max-content" : "0px";
    return `min(${progress * width}px, calc(var(--available-width) * ${progress}))`;
  });

  function animate(update: (deltaTime: number) => boolean) {
    let lastTime = performance.now();
    let frame = 0;

    function advance(now: number) {
      const deltaTime = Math.max(0, now - lastTime) / 1000;
      lastTime = now;

      if (update(deltaTime)) {
        frame = requestMotionFrame(advance);
      }
    }

    frame = requestMotionFrame(advance);

    return () => cancelEffectsFrame(frame);
  }

  // 메뉴가 열리고 닫힐 때 진행 방향이 바뀌어도 기존 속도를 유지한다.
  $effect(() => {
    const target = Number(expanded);
    if (prefersReducedMotion.current) {
      expansion = { position: target, velocity: 0 };
      return;
    }

    const current = untrack(() => expansion);
    if (current.position === target && current.velocity === 0) return;

    const spring = expanded ? springs.expand : springs.collapse;
    return animate((deltaTime) => {
      expansion = stepSpring(expansion, target, deltaTime, spring);
      return expansion.position !== target || expansion.velocity !== 0;
    });
  });

  // 메뉴 선택 시 표시 영역의 중심과 너비를 따로 움직인다.
  $effect(() => {
    if (!menu.length || !links || !indicator) return;

    const item = links.querySelectorAll("a")[selected];

    if (!item || !expanded) {
      previousIndex = -1;
      indicator.hidden = !item;
      return;
    }

    const inset = item.classList.contains("home") ? 8 : 4;
    const targetCenter = item.offsetLeft + item.offsetWidth / 2;
    const targetWidth = Math.max(0, item.offsetWidth - inset);

    // 첫 표시와 크기 변경 시에는 목표 위치로 바로 맞춘다.
    const skipAnimation =
      prefersReducedMotion.current || previousIndex < 0 || previousIndex === selected;

    previousIndex = selected;
    indicator.hidden = false;
    const radius = indicator.offsetHeight / 2;

    function renderSelection() {
      const shape = selectionShape(selectionCenter.velocity);
      const width = Math.max(0, selectionWidth.position);
      const x = selectionCenter.position - width / 2;

      indicator.style.width = `${width}px`;
      indicator.style.transform =
        `translate3d(${x}px, 0, 0) ` + `scale(${shape.scaleX}, ${shape.scaleY})`;
      const left = radius * shape.left;
      const right = radius * shape.right;
      indicator.style.borderRadius = selectionCenter.velocity
        ? `${left}px ${right}px ${right}px ${left}px / 50%`
        : "";
    }

    if (skipAnimation) {
      selectionCenter = { position: targetCenter, velocity: 0 };
      selectionWidth = { position: targetWidth, velocity: 0 };
      renderSelection();
      return;
    }

    renderSelection();
    return animate((deltaTime) => {
      selectionCenter = stepSpring(selectionCenter, targetCenter, deltaTime, springs.selection);
      selectionWidth = stepSpring(selectionWidth, targetWidth, deltaTime, springs.selection);
      renderSelection();

      const moving = selectionCenter.position !== targetCenter || selectionCenter.velocity !== 0;
      const resizing = selectionWidth.position !== targetWidth || selectionWidth.velocity !== 0;
      return moving || resizing;
    });
  });
</script>

<div class="navigation-boundary">
  <nav
    class="liquid-navigation"
    aria-label="Main"
    inert={!expanded || progress < revealThreshold}
    data-liquid-ignore={!expanded && progress === 0 ? "" : undefined}
  >
    <div class="reveal" style:width={revealWidth} style:opacity>
      <div class="links" bind:this={links} bind:borderBoxSize={menu}>
        <span class="selection" bind:this={indicator} aria-hidden="true" hidden></span>

        {#each navigationItems as item, index (item.href)}
          <a
            href={language.href(item.href)}
            class={{ home: item.href === "/" }}
            aria-label={item.href === "/" ? item.label : undefined}
            aria-current={index === active ? "page" : undefined}
          >
            {#if item.href === "/"}
              <HomeIcon width="20" height="20" aria-hidden="true" />
            {:else}
              {item.label}
            {/if}
          </a>
        {/each}
      </div>
    </div>
  </nav>
</div>

<style>
  .navigation-boundary {
    --size: var(--navigation-height);
    --available-width: max(0px, calc(100dvw - 2 * (16px + var(--safe-inline))));

    position: relative;
    display: flex;
    justify-content: center;

    width: max-content;
    max-width: var(--available-width);
    min-width: 0;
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

    color: var(--glass-button-label);
    pointer-events: auto !important;
  }

  .liquid-navigation[data-liquid-ignore] {
    visibility: hidden;
  }

  .reveal {
    flex: 0 1 auto;
    min-width: 0;

    max-width: var(--available-width);

    height: var(--size);

    overflow-x: auto;
    overflow-y: hidden;

    overscroll-behavior-inline: contain;

    border-radius: 999px;
  }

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
    opacity: 0.07;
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
