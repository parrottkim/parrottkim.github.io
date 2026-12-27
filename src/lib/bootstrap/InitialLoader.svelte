<script lang="ts">
  import { asset } from "$app/paths";
  import { fade } from "svelte/transition";
  import { prefersReducedMotion } from "svelte/motion";

  let { progress, mounted }: { progress: number; mounted: boolean } = $props();
</script>

<div
  id="initial-loader"
  class="loader"
  data-mounted={mounted ? "" : undefined}
  data-liquid-ignore
  out:fade={{ duration: prefersReducedMotion.current ? 0 : 400 }}
>
  <div
    class="loader-content"
    role="progressbar"
    aria-label="Loading portfolio"
    aria-valuenow={progress}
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
        stroke-dashoffset={100 - progress}
      />
      <foreignObject x="18" y="18" width="44" height="44">
        <div
          class="loader-icon"
          style:--icon-url={`url("${asset("icons/liquid-ring.svg")}")`}
        ></div>
      </foreignObject>
    </svg>
    <span class="text-eyebrow">{progress}%</span>
  </div>
</div>

<style>
  :global(html:has(.loader[data-mounted]:not([hidden]))) {
    overflow: hidden;
  }

  .loader:global([hidden]) { display: none; }

  .loader {
    position: fixed;
    inset: 0;
    z-index: 10000;
    display: grid;
    place-items: center;
    background: var(--background);
    color: var(--foreground);
  }

  .loader-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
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
    transition: stroke-dashoffset 150ms ease-out;
  }

  .loader-icon {
    width: 100%;
    height: 100%;
    background-color: var(--foreground);
    mask: var(--icon-url) center / contain no-repeat;
  }

  @media (prefers-reduced-motion: reduce) {
    .progress {
      transition: none;
    }
  }
</style>
