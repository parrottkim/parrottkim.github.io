<script lang="ts">
	import { coverTrails } from './works-cover';

	const title = Array.from('SELECTED WORKS.');
	let cover: HTMLDivElement;
	let coverBackground: HTMLDivElement;
	let coverWaves: SVGSVGElement;
	let coverType: HTMLDivElement;

	export function getElements() {
		return { cover, coverBackground, coverWaves, coverType };
	}
</script>

<div class="works-cover" bind:this={cover} aria-hidden="true">
	<div class="works-cover-background" bind:this={coverBackground}></div>
	<svg
		class="works-cover-waves"
		bind:this={coverWaves}
		viewBox="0 0 1600 900"
		preserveAspectRatio="xMidYMid slice"
	>
		<defs>
			<linearGradient
				id="works-wave-ink"
				gradientUnits="userSpaceOnUse"
				x1="0"
				y1="0"
				x2="1600"
				y2="0"
			>
				<stop offset="0" stop-opacity=".12" />
				<stop offset=".32" stop-opacity=".22" />
				<stop offset=".58" stop-opacity=".8" />
				<stop offset=".77" stop-opacity="1" />
				<stop offset="1" stop-opacity=".2" />
			</linearGradient>
		</defs>
		<g fill="none">
			{#each coverTrails as trail (trail.d)}
				<g data-cover-trail>
					<path
						d={trail.d}
						pathLength="100"
						stroke="url(#works-wave-ink)"
						stroke-width={trail.width}
						opacity={trail.opacity}
						stroke-dasharray="100 101"
						stroke-dashoffset="100"
					/>
					<path
						class="works-cover-wave-head"
						d={trail.d}
						pathLength="100"
						stroke-width={trail.width + 0.45}
						stroke-opacity={Math.min(1, trail.opacity + 0.26)}
						opacity="0"
						stroke-dasharray="3.8 103.8"
						stroke-dashoffset="3.8"
					/>
				</g>
			{/each}
		</g>
	</svg>
</div>
<div class="works-cover-layout">
	<div class="works-cover-type" bind:this={coverType}>
		{#each [0, 1, 2] as row (row)}
			<div class="works-cover-line" class:is-outline={row !== 0} data-cover-line>
				<div class="works-cover-text">
					{#each title as char, index (index)}<span
							class="works-cover-char"
							data-cover-layout={index}
							data-cover-glyph={row === 0 ? index : undefined}>{char}</span
						>{/each}<span class="works-cover-baseline" data-cover-baseline></span>
				</div>
				{#if row !== 0}
					<svg
						class="works-cover-outline-art"
						data-cover-outline
						width="100%"
						height="100%"
						aria-hidden="true"
					>
						<defs>
							<mask
								id={'works-outline-' + row}
								maskUnits="userSpaceOnUse"
								maskContentUnits="userSpaceOnUse"
								x="-4"
								y="-4"
								width="110%"
								height="150%"
							>
								<g fill="none" stroke="white" stroke-width="2" stroke-linejoin="round">
									{#each title as char, index (index)}
										<text data-cover-glyph={index} class="works-cover-mask-glyph">{char}</text>
									{/each}
								</g>
								<g fill="black" stroke="none">
									{#each title as char, index (index)}
										<text data-cover-glyph={index} class="works-cover-mask-glyph">{char}</text>
									{/each}
								</g>
							</mask>
						</defs>
						<rect
							x="-4"
							y="-4"
							width="110%"
							height="150%"
							fill="currentColor"
							fill-opacity={row === 1 ? 0.55 : 0.32}
							mask={'url(#works-outline-' + row + ')'}
						/>
					</svg>
				{/if}
			</div>
		{/each}
	</div>
</div>
