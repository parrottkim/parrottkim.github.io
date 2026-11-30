<script lang="ts">
	import { onMount } from 'svelte';
	import { gsap } from 'gsap';
	import { bindManifesto } from './manifesto';

	let manifesto: HTMLElement;
	let texture: HTMLCanvasElement;
	let question: HTMLParagraphElement;
	let label: HTMLParagraphElement;

	onMount(() => {
		const motion = gsap.matchMedia();
		motion.add('(prefers-reduced-motion: no-preference)', () => {
			const stage = bindManifesto(
				manifesto,
				texture,
				question,
				label.querySelectorAll('.manifesto-word')
			);

			return () => stage.destroy();
		});

		return () => motion.revert();
	});
</script>

<section
	class="manifesto portfolio-section"
	aria-labelledby="manifesto-title"
	bind:this={manifesto}
>
	<canvas class="manifesto-texture" aria-hidden="true" bind:this={texture}></canvas>
	<svg class="manifesto-filters" width="0" height="0" aria-hidden="true">
		<defs>
			<filter id="manifesto-question-outline">
				<feMorphology in="SourceAlpha" operator="erode" radius="1.1" result="interior" />
				<feComposite in="SourceGraphic" in2="interior" operator="out" />
			</filter>
		</defs>
	</svg>
	<div class="page-container">
		<p class="manifesto-type manifesto-question" aria-hidden="true" bind:this={question}>
			<span class="manifesto-question-outline">WHAT MATTERS?</span>
			<span class="manifesto-question-fill">
				<span class="manifesto-question-contours">WHAT MATTERS?</span>
			</span>
		</p>
		<p id="manifesto-title" class="manifesto-type manifesto-label" bind:this={label}>
			<span class="sr-only">DESIGNED TO MATTER.</span>
			<span class="manifesto-word" aria-hidden="true">DESIGNED</span>
			<span class="manifesto-phrase" aria-hidden="true">
				<span class="manifesto-word">TO</span>
				<span class="manifesto-word">MATTER.</span>
			</span>
		</p>
	</div>
</section>

<style>
	.manifesto {
		position: relative;
		isolation: isolate;
		display: grid;
		align-items: center;
		min-block-size: clamp(12rem, 23vw, 24rem);
		margin-block: var(--principles-gap);
		padding-block: clamp(1.25rem, 2vw, 2.25rem);
		overflow: hidden;

		color: var(--foreground);
		background: var(--background);
		border-block: 1px solid var(--border);
	}

	.manifesto > .page-container {
		position: relative;
		z-index: 2;
		width: 100%;
	}

	@media (prefers-reduced-motion: no-preference) {
		.manifesto:not([data-reveal-started]) .manifesto-label {
			visibility: hidden;
		}
	}

	.manifesto-texture {
		position: absolute;
		inset: 0;
		z-index: 0;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}

	.manifesto-texture:not([data-webgl]) {
		background-image: repeating-radial-gradient(
			ellipse 82% 145% at 86% 15%,
			transparent 0 14px,
			color-mix(in srgb, var(--accent) 46%, transparent) 15px,
			transparent 16px 19px
		);
	}

	@media (prefers-reduced-motion: no-preference) {
		.manifesto-texture:not([data-webgl]) {
			mask-image: linear-gradient(
				to top,
				black calc(var(--manifesto-reveal, 0%) * 1.16 - 10%),
				transparent calc(var(--manifesto-reveal, 0%) * 1.16)
			);
		}
	}

	.manifesto-label,
	.manifesto-phrase {
		display: flex;
		gap: 0.22em;
	}

	.manifesto-type {
		font-family: var(--font-display);
		font-size: clamp(2rem, 7.5vw, 8.5rem);
		font-weight: 600;
		line-height: 1.05;
		letter-spacing: var(--type-display-tracking);
	}

	.manifesto-filters {
		position: absolute;
		pointer-events: none;
	}

	.manifesto-question {
		--contour-fill: 0%;

		display: none;
		position: absolute;
		inset-block-start: 50%;
		inset-inline-start: var(--page-gutter);
		margin: 0;
		translate: 0 -50%;
		white-space: nowrap;
		pointer-events: none;
	}

	@media (prefers-reduced-motion: no-preference) {
		.manifesto-question {
			display: block;
		}
	}

	.manifesto-question-outline {
		display: block;
		filter: url('#manifesto-question-outline');
		opacity: calc(72% - var(--contour-fill) * 0.34);
	}

	.manifesto-question-fill {
		position: absolute;
		inset: 0;
		clip-path: inset(calc(100% - var(--contour-fill)) 0 0);
	}

	.manifesto-question-contours {
		display: block;
		color: transparent;
		background-color: color-mix(in srgb, var(--accent) 72%, var(--foreground));
		background-clip: text;
		mask: url('./manifesto-contours.svg') center / 100% 100% no-repeat;
	}

	.manifesto-label {
		flex-wrap: wrap;
		row-gap: 0;
	}

	.manifesto-word {
		display: block;
		backface-visibility: hidden;
		transform-origin: center bottom;
	}

	@media (max-width: 768px) {
		.manifesto-type {
			font-size: 7.5vw;
		}

		.manifesto-label {
			flex-wrap: nowrap;
			white-space: nowrap;
		}
	}
</style>
