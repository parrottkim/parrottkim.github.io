<script lang="ts">
  import Logo from "#lib/components/Logo.svelte";
  import { untrack } from "svelte";
  import { cubicInOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";

  let {
    progress,
    ready,
    mounted,
    oncomplete,
  }: {
    progress: number;
    ready: boolean;
    mounted: boolean;
    oncomplete: () => void;
  } = $props();

  let displayedProgress = $state(0);
  const percent = $derived(Math.floor(displayedProgress));

  $effect(() => {
    const complete = ready;
    const target = complete ? 100 : Math.min(progress, 99);
    if (prefersReducedMotion.current) {
      displayedProgress = target;
      if (complete) {
        untrack(() => oncomplete());
      }
      return;
    }
    if (!target) return;

    let lastTime = performance.now();
    let completionTimeout: ReturnType<typeof setTimeout>;

    function advance(now: number) {
      // GPU 초기화 후에도 한 프레임에 최대 5%p씩만 진행한다.
      const deltaTime = Math.max(0, Math.min(32, now - lastTime));
      lastTime = now;
      const remaining = target - displayedProgress;
      const speed = Math.min(0.15625, 0.035 + remaining / 120);
      displayedProgress = Math.min(target, displayedProgress + speed * deltaTime);
      if (displayedProgress < target) {
        frame = requestAnimationFrame(advance);
      } else if (complete) {
        completionTimeout = setTimeout(oncomplete, 100);
      }
    }
    let frame = requestAnimationFrame(advance);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(completionTimeout);
    };
  });

  // 장면이 준비되면 링부터 사라진다.
  function reveal(node: HTMLElement) {
    node.dataset.revealing = "";
    return {
      duration: prefersReducedMotion.current ? 0 : 560,
      easing: cubicInOut,
      css: (t: number) => `opacity: ${t};`,
    };
  }
</script>

<div id="initial-loader" class="loader" data-mounted={mounted ? "" : undefined} out:reveal>
  <div
    class="loader-content"
    role="progressbar"
    aria-label="Loading portfolio"
    aria-valuenow={percent}
    aria-valuemin="0"
    aria-valuemax="100"
  >
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="38" />
      <circle
        class="progress"
        cx="40"
        cy="40"
        r="38"
        pathLength="100"
        stroke-dasharray="100"
        stroke-dashoffset={100 - displayedProgress}
      />
      <g transform="translate(18 18)">
        <Logo size={44} />
      </g>
    </svg>
    <span class="text-eyebrow">{percent}%</span>
  </div>
</div>

<style>
  .loader:global([hidden]) {
    display: none;
  }

  .loader {
    position: absolute;
    inset: 0;
    z-index: 10001;
    background: var(--background);
    color: var(--foreground);
  }

  @media (pointer: coarse) {
    .loader {
      --extra: var(--scene-overscan, calc(100lvh - 100dvh + 32px));
      inset-block-end: calc(-1 * var(--extra));
    }
  }

  .loader-content {
    position: fixed;
    inset: 0;
    height: 100dvh;
    display: flex;
    justify-content: center;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
  }

  @media (prefers-reduced-motion: no-preference) {
    .loader:global([data-revealing]) svg {
      transform: scale(1.24);
      opacity: 0;
      transition:
        transform 460ms cubic-bezier(0.4, 0, 0.2, 1),
        opacity 300ms 90ms;
    }

    .loader:global([data-revealing]) span {
      opacity: 0;
      transform: translateY(4px);
      transition:
        opacity 180ms,
        transform 240ms;
    }
  }

  svg {
    display: block;
    width: 5rem;
  }

  circle {
    fill: none;
    stroke: var(--loading-track);
    stroke-width: 1.5;
  }

  .progress {
    stroke: var(--loading-bar);
    transform: rotate(-90deg);
    transform-origin: center;
  }
</style>
