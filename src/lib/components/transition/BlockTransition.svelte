<script lang="ts">
	import { tick, onDestroy } from 'svelte';
	import { gsap } from 'gsap';
	import type { TransitionDirection } from '#lib/navigation/blueprint-transition.ts';

	let block: HTMLDivElement;

	let direction = $state<TransitionDirection>('forward');
	let projectNumber = $state('01');

	let animation: gsap.core.Tween | undefined;

	let message = $derived(direction === 'forward' ? 'OPENING CASE STUDY.' : 'RETURNING TO WORKS.');

	function prepare(nextDirection: TransitionDirection, number: string) {
		direction = nextDirection;
		projectNumber = number;

		gsap.set(block, {
			visibility: 'visible'
		});
	}

	function move(clipPath: string) {
		return new Promise<void>((resolve) => {
			animation = gsap.to(block, {
				clipPath,
				duration: 0.35,
				ease: 'power3.inOut',
				onComplete: () => {
					animation = undefined;
					resolve();
				},
				onInterrupt: resolve
			});
		});
	}

	export async function cover(nextDirection: TransitionDirection, number: string) {
		reset();

		if (!block) return;

		prepare(nextDirection, number);

		gsap.set(block, {
			clipPath: direction === 'forward' ? 'inset(0% 100% 0% 0%)' : 'inset(0% 0% 0% 100%)'
		});

		await tick();

		if (block) {
			await move('inset(0% 0% 0% 0%)');
		}
	}

	export function hold(nextDirection: TransitionDirection, number: string) {
		reset();

		if (!block) return;

		prepare(nextDirection, number);

		gsap.set(block, {
			clipPath: 'inset(0% 0% 0% 0%)'
		});
	}

	export async function reveal() {
		if (!block) return;

		await move(direction === 'forward' ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)');

		reset();
	}

	export function reset() {
		animation?.kill();
		animation = undefined;

		if (block) {
			gsap.set(block, {
				visibility: 'hidden'
			});
		}
	}

	onDestroy(reset);
</script>

<div class="block-transition" bind:this={block} aria-hidden="true">
	<div class="block-transition-message">
		<span class="text-eyebrow">
			PROJECT INDEX — {projectNumber}
		</span>

		<span class="block-transition-title">
			{message}
		</span>
	</div>
</div>

<style>
	.block-transition {
		position: fixed;
		z-index: 100;
		inset-block: var(--notice-height) 0;
		inset-inline: 0;
		display: grid;
		place-items: center;
		visibility: hidden;
		background: var(--transition-background);
		color: var(--foreground);
	}

	.block-transition-message {
		display: grid;
		inline-size: 100%;
		max-inline-size: var(--container-width);
		padding-inline: var(--page-gutter);
		gap: var(--grid-gap);
		text-align: start;
	}

	.block-transition-message > .text-eyebrow {
		padding-block-end: var(--grid-gap);
		border-block-end: 1px solid var(--primary);
		color: var(--primary);
	}

	.block-transition-title {
		font-family: var(--font-display);
		font-size: var(--font-size-h1);
		font-weight: 700;
		line-height: var(--type-display-leading);
		letter-spacing: var(--type-display-tracking);
	}
</style>
