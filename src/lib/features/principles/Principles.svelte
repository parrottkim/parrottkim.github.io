<script lang="ts">
	import { onMount } from 'svelte';
	import { gsap } from 'gsap';
	import { bindPrinciples } from './principles';

	const designPrinciples = [
		{
			title: 'Question.',
			description: '무엇을 만들 것인지보다, 누구에게 왜 필요한지를 먼저 고민합니다.'
		},
		{
			title: 'Structure.',
			description: '복잡한 아이디어를 명확하고 직관적인 구조로 정리합니다.'
		},
		{
			title: 'Detail.',
			description: '작은 디테일까지 다듬어 경험의 완성도를 높입니다.'
		}
	].map((principle, index) => ({
		...principle,
		number: String(index + 1).padStart(2, '0')
	}));

	let principles: HTMLElement;
	let stage: ReturnType<typeof bindPrinciples>;

	export function prepareReturn() {
		return stage?.prepareReturn();
	}

	onMount(() => {
		const page = principles.closest('main');
		if (!page) return;

		const intro = page.querySelector('#intro');
		const motion = gsap.matchMedia();

		motion.add('(prefers-reduced-motion: no-preference)', () => {
			stage = bindPrinciples(page, principles, () => {
				const { top, height } = principles.getBoundingClientRect();
				const centeredTop = top + (height - window.innerHeight) / 2;
				const introTop = intro?.getBoundingClientRect().top ?? centeredTop;

				return window.scrollY + Math.max(introTop, centeredTop);
			});

			return () => {
				stage?.destroy();
				stage = undefined;
			};
		});

		return () => motion.revert();
	});
</script>

<section
	id="principles"
	class="principles portfolio-section page-container"
	aria-labelledby="principles-title"
	bind:this={principles}
>
	<span id="principles-title" class="text-eyebrow">DESIGN PRINCIPLES</span>

	<div class="principles-body">
		<div>
			{#each designPrinciples as principle, index (principle.title)}
				<div class="principles-item" class:is-active={index === 0}>
					<span class="principles-marker" aria-hidden="true"></span>

					<span class="principles-index text-eyebrow">{principle.number}</span>

					<h3 class="principles-title">{principle.title}</h3>
				</div>
			{/each}
		</div>

		<div class="principles-details" aria-live="polite" aria-atomic="true">
			{#each designPrinciples as principle, index (principle.title)}
				<div class="principles-detail" class:is-active={index === 0}>
					<p class="principles-description">{principle.description}</p>
				</div>
			{/each}
		</div>
	</div>

	<div class="principles-progress" aria-hidden="true">
		{#each designPrinciples as principle, index (principle.title)}
			<span class="principles-segment" class:is-active={index === 0}></span>
		{/each}
	</div>
</section>

<style>
	.principles {
		display: grid;
		gap: clamp(1.25rem, 3vw, 2.75rem);
	}

	.principles .text-eyebrow {
		font-size: clamp(0.625rem, 1vw, 0.75rem);
	}

	.principles-body {
		display: grid;
		grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
		gap: clamp(1rem, 2.25vw, 2.5rem);
		align-items: center;
	}

	.principles-item {
		display: grid;
		grid-template-columns: clamp(1.2rem, 1.45vw, 1.5rem) minmax(0, 1fr);
		align-content: center;
		align-items: center;
		column-gap: clamp(0.5rem, 1.25vw, 1.125rem);
		row-gap: clamp(0.2rem, 0.5vw, 0.45rem);
		min-block-size: clamp(3.4rem, min(9.5vw, 13svh), 6.75rem);
		padding-block: 0.5rem;
		border-bottom: 1px solid var(--border);
	}

	.principles-marker {
		position: relative;
		grid-row: 1 / span 2;
		grid-column: 1;
		justify-self: center;
		inline-size: clamp(0.8rem, 0.95vw, 1rem);
		aspect-ratio: 1;
		border: 1px solid color-mix(in srgb, var(--muted) 65%, var(--background));
		transform: rotate(45deg);
	}

	.principles-marker::after {
		content: '';
		position: absolute;
		inset: 26%;
		background: var(--accent);
		opacity: 0;
	}

	@media (prefers-reduced-motion: no-preference) {
		.principles-marker {
			transition: border-color 220ms ease;
		}

		.principles-marker::after {
			transition: opacity 220ms ease;
		}

		.principles-item.is-active .principles-marker {
			border-color: var(--accent);
		}

		.principles-item.is-active .principles-marker::after {
			opacity: 1;
		}
	}

	.principles-index {
		grid-area: 1 / 2;
		transition: color 220ms ease;
	}

	.principles-title {
		grid-area: 2 / 2;
		min-width: 0;
		margin: 0;
		font-size: clamp(1.5rem, 3.3vw, 3.25rem);
		font-weight: 400;
		line-height: 1.12;
		letter-spacing: -0.045em;
		color: color-mix(in srgb, var(--foreground) 52%, var(--background));
		transition:
			color 220ms ease,
			font-weight 220ms ease;
	}

	.principles-item.is-active .principles-title {
		color: var(--foreground);
		font-weight: 600;
	}

	.principles-item.is-active .principles-index {
		color: var(--accent);
	}

	.principles-details {
		display: grid;
		perspective: 1000px;
	}

	.principles-detail {
		display: grid;
		grid-area: 1 / 1;
		align-content: center;
		gap: clamp(0.8rem, 1.7vw, 1.5rem);
		min-inline-size: 0;
		max-inline-size: 42rem;
		padding-block: clamp(0.75rem, 1.75vw, 1.5rem);
		opacity: 0;
		visibility: hidden;
		backface-visibility: hidden;
	}

	.principles-detail::before {
		content: '';
		inline-size: clamp(1.5rem, 3vw, 2.5rem);
		block-size: 1px;
		background: var(--accent);
	}

	.principles-detail.is-active {
		opacity: 1;
		visibility: visible;
	}

	.principles-description {
		max-inline-size: 18em;
		margin: 0;
		font-size: clamp(1.125rem, 2.4vw, 2.15rem);
		font-weight: 500;
		line-height: 1.5;
		letter-spacing: var(--type-lead-tracking);
		text-wrap: balance;
		word-break: keep-all;
	}

	.principles-progress {
		display: flex;
		justify-self: end;
		gap: 4px;
		margin-block-start: clamp(0.5rem, 2.2vw, 1.75rem);
	}

	.principles-segment {
		inline-size: clamp(1.125rem, 3.3vw, 2.75rem);
		block-size: 2px;
		background: var(--border);
		transition: background-color 220ms ease;
	}

	.principles-segment.is-active {
		background: var(--accent);
	}

	@media (max-width: 768px) {
		.principles-body {
			grid-template-columns: 1fr;
			gap: clamp(2rem, 9vw, 2.5rem);
		}

		.principles-item {
			grid-template-columns: 1rem minmax(0, 1fr);
			column-gap: 0.6875rem;
			row-gap: 0.35rem;
			min-block-size: clamp(4rem, 8.25svh, 4.75rem);
			padding-block: 0.625rem;
		}

		.principles-marker {
			inline-size: 0.74rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.principles-body {
			grid-template-columns: 1fr;
		}

		.principles-details {
			gap: 1.5rem;
			perspective: none;
		}

		.principles-detail {
			grid-area: auto;
			visibility: visible;
			opacity: 1;
			transform: none;
		}

		.principles-progress {
			display: none;
		}

		.principles-item .principles-title {
			color: var(--foreground);
		}
	}
</style>
