<script lang="ts">
  let size = $state<readonly ResizeObserverSize[]>([]);

  $effect(() => {
    const root = document.documentElement;
    root.style.setProperty("--construction-notice-height", `${size[0]?.blockSize ?? 0}px`);
    return () => root.style.removeProperty("--construction-notice-height");
  });
</script>

<div class="construction-notice text-caption font-mono" bind:borderBoxSize={size}>
  <svg
    class="construction-icon"
    viewBox="0 0 32 28"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      d="M13.5 5 Q16 1 18.5 5
			   L28.4 22 Q30.8 26 26.2 26
			   H5.8 Q1.2 26 3.6 22 Z"
    />

    <g transform="translate(9.5 9.5) scale(0.6)" stroke-width="2">
      <circle cx="12.35" cy="4.5" r="2.45" />
      <path
        d="M2.1 11.2 4.1 8.5
				   Q4.5 8 5.3 8 H7.9
				   Q8.5 8 9.1 8.3 L11.1 9.3
				   Q12 9.8 12.2 10.8 L13.2 16.1"
      />
      <path d="m7.9 8-3.1 4.7m6.3-3.4-3 5.2" />
      <path d="m4.5 15.8-1.4 6.1m6.8-3.4v3.4" />
      <path d="m2.1 11.2 14.1 7.9" />
      <path
        d="M13.7 21.9
				   q.7-2.5 2.5-3.1
				   1-.4 1.6-2.2
				   .5-1.4 1.4-.3
				   1.3 1.6 3 5.6Z"
      />
    </g>
  </svg>

  <span>This site is under construction.</span>
</div>

<style>
  .construction-notice {
    position: fixed;
    inset: 0 0 auto;
    z-index: 5;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.5rem;

    padding: calc(0.75rem + env(safe-area-inset-top, 0px)) var(--page-gutter) 0.75rem;

    border-block-end: 1px solid currentColor;
    background: #f9d923;
    color: #181818;
    pointer-events: none;
  }

  .construction-icon {
    display: block;
    flex-shrink: 0;
    inline-size: 1.75em;
    aspect-ratio: 32 / 28;
  }

  .construction-notice + :global(.top-controls) {
    top: var(--construction-notice-height, 0px);
  }

  .construction-notice + :global(.top-controls .toolbar) {
    padding-top: 0;
  }

  :global(body:has(.construction-notice) #initial-loader) {
    top: var(--construction-notice-height, 0px);
  }
</style>
