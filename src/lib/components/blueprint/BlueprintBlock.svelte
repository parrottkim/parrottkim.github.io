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

							{#each [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as percent (percent)}
								<line
									x1={`${percent}%`}
									x2={`${percent}%`}
									y1={percent % 50 === 0 ? '0%' : '30%'}
									y2={percent % 50 === 0 ? '100%' : '70%'}
									pathLength="1"
									data-blueprint-stroke
									data-blueprint-detail
								/>
							{/each}
						{:else}
							<rect width="100%" height="100%" pathLength="1" data-blueprint-stroke />

							{#if variant === 'placeholder'}
								<g opacity="0.25">
									<line
										x1="0"
										y1="0"
										x2="100%"
										y2="100%"
										pathLength="1"
										data-blueprint-stroke
										data-blueprint-detail
									/>

									<line
										x1="0"
										y1="100%"
										x2="100%"
										y2="0"
										pathLength="1"
										data-blueprint-stroke
										data-blueprint-detail
									/>
								</g>
							{/if}
						{/if}
					</svg>

					{#if variant === 'bounds'}
						{#each ['tl', 'tr', 'bl', 'br'] as corner (corner)}
							<span class="blueprint-handle {corner}">
								<svg viewBox="0 0 5 5">
									<rect
										x="0.5"
										y="0.5"
										width="4"
										height="4"
										pathLength="1"
										fill="var(--background)"
										data-blueprint-stroke
										data-blueprint-detail
									/>
								</svg>
							</span>
						{/each}
					{/if}
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	/* Layout */

	.blueprint-block {
		position: relative;
		min-inline-size: 0;
		min-block-size: 0;
	}

	.blueprint-content {
		min-inline-size: 0;
		visibility: var(--blueprint-content-visibility, visible);
	}

	/* Art & Progress */

	.blueprint-art {
		--blueprint-bleed-inline: 5px;
		--blueprint-bleed-block: 5px;

		--wipe-progress: var(--blueprint-reveal, 0);
		--draw-progress: var(--blueprint-draw, 0);

		position: absolute;
		inset-inline: calc(-1 * var(--blueprint-bleed-inline));
		inset-block: calc(-1 * var(--blueprint-bleed-block));
		overflow: clip;
		pointer-events: none;
	}

	/* Wipe */

	.blueprint-wipe {
		position: absolute;
		inset: 0;
		overflow: clip;
		translate: calc(100% * var(--wipe-progress)) 0;
	}

	.blueprint-drawing {
		position: absolute;
		inset-inline: var(--blueprint-bleed-inline);
		inset-block: var(--blueprint-bleed-block);

		translate: calc((100% + 2 * var(--blueprint-bleed-inline)) * var(--wipe-progress) * -1) 0;
	}

	/* Drawing */

	.blueprint-art svg {
		position: relative;
		display: block;
		inline-size: 100%;
		block-size: 100%;
		overflow: visible;
		stroke: var(--primary);
		stroke-width: 1px;
	}

	[data-blueprint-stroke] {
		--start: var(--structure-start, 0);
		--end: var(--structure-end, 1);
		--progress: clamp(
			0,
			calc((var(--draw-progress) - var(--start)) / (var(--end) - var(--start))),
			1
		);
		stroke-dasharray: 1;
		stroke-dashoffset: calc(1 - var(--progress));
	}

	[data-blueprint-detail] {
		--start: var(--detail-start, 0);
		--end: var(--detail-end, 1);
	}

	/* Fill */

	.blueprint-fill {
		position: absolute;
		inset: 0;
		background: var(--primary);
		transform: scaleX(var(--blueprint-fill, 0));
		transform-origin: left center;
	}

	/* Bounds */

	[data-blueprint='bounds'] .blueprint-art {
		--detail-end: 0.3;
		--structure-start: var(--detail-end);
	}

	.blueprint-handle {
		position: absolute;
		inline-size: 5px;
		block-size: 5px;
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

	/* Placeholder */

	[data-blueprint='placeholder'] .blueprint-art {
		--structure-end: 0.6;
		--diagonal-switch: 0.8;
	}

	[data-blueprint='placeholder'] [data-blueprint-detail]:first-child {
		--detail-start: var(--structure-end);
		--detail-end: var(--diagonal-switch);
	}

	[data-blueprint='placeholder'] [data-blueprint-detail]:last-child {
		--detail-start: var(--diagonal-switch);
	}

	/* Ruler */

	[data-blueprint='ruler'] .blueprint-art {
		--blueprint-bleed-inline: 0px;

		--structure-end: 0.7;
		--detail-start: var(--structure-end);

		inset-block: 50% auto;
		block-size: calc(9px + 2 * var(--blueprint-bleed-block));
		translate: 0 -50%;
	}
</style>
