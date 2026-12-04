<script lang="ts">
	import type { Snippet } from 'svelte';

	type Variant = 'outline' | 'bounds' | 'placeholder' | 'ruler';

	let {
		variant = 'outline',
		showArt = false,
		children
	}: {
		variant?: Variant;
		showArt?: boolean;
		children: Snippet;
	} = $props();
</script>

<div class="blueprint-block" data-blueprint={variant}>
	<div class="blueprint-content">
		{@render children()}
	</div>

	{#if showArt}
		<div class="blueprint-art" aria-hidden="true">
			<div class="blueprint-wipe">
				<div class="blueprint-drawing">
					<div class="blueprint-fill"></div>
					<svg width="100%" height="100%" fill="none">
						{#if variant === 'ruler'}
							<line x1="0" y1="50%" x2="100%" y2="50%" pathLength="1" data-blueprint-stroke />
							{#each Array.from({ length: 11 }) as _, i}
								<line
									x1={`${i * 10}%`}
									x2={`${i * 10}%`}
									y1={i % 5 === 0 ? '0%' : '30%'}
									y2={i % 5 === 0 ? '100%' : '70%'}
									pathLength="1"
									data-blueprint-stroke
								/>
							{/each}
						{:else}
							<rect width="100%" height="100%" pathLength="1" data-blueprint-stroke />

							{#if variant === 'placeholder'}
								<g opacity="0.25">
									<line x1="0" y1="0" x2="100%" y2="100%" />
									<line x1="100%" y1="0" x2="0" y2="100%" />
								</g>
							{/if}
						{/if}
					</svg>

					{#if variant === 'bounds'}
						{#each ['tl', 'tr', 'bl', 'br'] as corner}
							<i class="blueprint-handle {corner}"></i>
						{/each}
					{/if}
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	.blueprint-block {
		position: relative;
		min-inline-size: 0;
		min-block-size: 0;
	}

	.blueprint-content {
		min-inline-size: 0;
		visibility: var(--blueprint-content-visibility, visible);
	}

	.blueprint-art {
		--blueprint-bleed: 5px;
		--wipe-progress: var(--blueprint-reveal, 0);

		position: absolute;
		inset: calc(-1 * var(--blueprint-bleed));
		overflow: clip;
		pointer-events: none;
	}

	.blueprint-wipe {
		position: absolute;
		inset: 0;
		overflow: clip;
		translate: calc(100% * var(--wipe-progress)) 0;
	}

	.blueprint-drawing {
		position: absolute;
		inset: var(--blueprint-bleed);
		/* Move the clip window while holding the drawing in its original position. */
		translate: calc((100% + 2 * var(--blueprint-bleed)) * var(--wipe-progress) * -1) 0;
	}

	.blueprint-art svg {
		position: relative;
		display: block;
		inline-size: 100%;
		block-size: 100%;
		overflow: visible;
		stroke: var(--accent);
		stroke-width: 1px;
	}

	.blueprint-fill {
		position: absolute;
		inset: 0;
		background: var(--accent);
		transform: scaleX(var(--blueprint-fill, 0));
		transform-origin: left center;
	}

	[data-blueprint-stroke] {
		stroke-dasharray: 1;
		stroke-dashoffset: calc(1 - var(--blueprint-draw, 0));
	}

	.blueprint-handle,
	.blueprint-art svg g {
		opacity: clamp(0, calc((var(--blueprint-draw, 0) - 0.75) * 4), 1);
	}

	.blueprint-handle {
		position: absolute;
		inline-size: 5px;
		block-size: 5px;
		border: 1px solid var(--accent);
		background: var(--background);
	}

	.blueprint-handle.tl {
		inset-block-start: 0;
		inset-inline-start: 0;
		translate: -50% -50%;
	}

	.blueprint-handle.tr {
		inset-block-start: 0;
		inset-inline-end: 0;
		translate: 50% -50%;
	}

	.blueprint-handle.bl {
		inset-block-end: 0;
		inset-inline-start: 0;
		translate: -50% 50%;
	}

	.blueprint-handle.br {
		inset-block-end: 0;
		inset-inline-end: 0;
		translate: 50% 50%;
	}

	[data-blueprint='ruler'] .blueprint-art {
		inset-block: 50% auto;
		block-size: calc(9px + 2 * var(--blueprint-bleed));
		translate: 0 -50%;
	}
</style>
