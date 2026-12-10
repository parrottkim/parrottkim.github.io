<script lang="ts">
	import { onMount } from 'svelte';
	import { mountGooeyCursor } from './gooey-cursor';

	let layer: HTMLDivElement;

	onMount(() => mountGooeyCursor(layer));
</script>

<div class="gooey-cursor-layer" bind:this={layer} aria-hidden="true"></div>

<style>
	.gooey-cursor-layer {
		position: fixed;
		inset: 0;
		z-index: 1000;
		overflow: hidden;
		pointer-events: none;

		color: var(--gooey-cursor-color, var(--hero-tunnel-star-1, #202124));
	}

	/* Hide the native cursor only while Gooey Cursor is active. */
	@media (any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference) {
		:global(
			html.gooey-cursor-active:not(:has(.intro.video-playing .intro-title-lens[data-active]))
		),
		:global(
			html.gooey-cursor-active:not(:has(.intro.video-playing .intro-title-lens[data-active])) *
		) {
			cursor: none !important;
		}
	}

	/* Disable during the intro lens animation. */
	:global(html:has(.intro.video-playing .intro-title-lens[data-active])) .gooey-cursor-layer {
		visibility: hidden;
	}

	/* Accessibility */
	@media (prefers-reduced-motion: reduce) {
		.gooey-cursor-layer {
			display: none;
		}
	}

	/* Touch-only devices */
	@media (any-hover: none), (any-pointer: coarse) and (not (any-pointer: fine)) {
		.gooey-cursor-layer {
			display: none;
		}
	}
</style>
