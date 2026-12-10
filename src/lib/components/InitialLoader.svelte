<script module lang="ts">
	import type { DataTexture } from 'three';
	import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

	export type HeroAssets = {
		model: GLTF;
		environment: DataTexture | null;
		onReady: () => void;
	};
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { loadResources, models } from '#lib/resources/index.ts';

	let {
		onLoad,
		onReveal
	}: {
		onLoad: (assets: HeroAssets) => void;
		onReveal: () => void;
	} = $props();

	const fadeDurationMs = 500;
	const hexagon = '30,4 52.5,17 52.5,43 30,56 7.5,43 7.5,17';
	let progress = $state<SVGPolygonElement>();
	let fading = $state(false);
	let visible = $state(true);

	onMount(() => {
		if (progress) return loadPortfolio(progress);
	});

	function loadPortfolio(polygon: SVGPolygonElement) {
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const studioController = new AbortController();
		let disposed = false;
		let finished = false;
		let timedOut = false;
		let revealFrame = 0;
		let removeTimer: ReturnType<typeof setTimeout> | undefined;

		const studioTimeout = setTimeout(() => studioController.abort(), 8000);
		const loading = loadResources(advance, studioController.signal);
		const timeout = setTimeout(() => {
			console.warn('[Loader] 로딩 시간 초과');
			timedOut = true;
			finishIfReady();
		}, 5000);

		function advance(value: number) {
			if (finished) return;
			polygon.style.strokeDashoffset = String(1 - value);
			finishIfReady();
		}

		function finishIfReady() {
			if (timedOut && models.macbook && loading.studioEnvironment !== undefined) finish();
		}

		function finish() {
			if (finished) return;
			finished = true;
			clearTimeout(timeout);
			clearTimeout(studioTimeout);

			polygon.style.strokeDashoffset = '0px';
			const hexagonReady = Promise.allSettled(
				polygon.getAnimations().map((animation) => animation.finished)
			);

			async function reveal() {
				await hexagonReady;
				if (disposed) return;

				// Paint the completed hexagon before fading it out.
				revealFrame = requestAnimationFrame(() => {
					revealFrame = requestAnimationFrame(() => {
						fading = true;
						onReveal();
						removeTimer = setTimeout(() => (visible = false), reducedMotion ? 0 : fadeDurationMs);
					});
				});
			}

			if (models.macbook) {
				onLoad({
					model: models.macbook,
					environment: loading.studioEnvironment ?? null,
					onReady: () => void reveal()
				});
			} else {
				void reveal();
			}
		}

		void loading.done.then(finish, (error) => {
			console.error('[Loader] 초기화 실패', error);
			finish();
		});

		return () => {
			disposed = true;
			finished = true;
			clearTimeout(timeout);
			clearTimeout(studioTimeout);
			studioController.abort();
			loading.studioEnvironment?.dispose();
			cancelAnimationFrame(revealFrame);
			clearTimeout(removeTimer);
		};
	}
</script>

{#if visible}
	<div
		id="initial-loader"
		style:--fade-duration={`${fadeDurationMs}ms`}
		class:fading
		role="status"
		aria-label="로딩 중"
		data-native-cursor
	>
		<div class="loader-symbol">
			<svg viewBox="0 0 60 60" aria-hidden="true">
				<polygon class="hexagon-track" points={hexagon} />
				<polygon class="hexagon-progress" pathLength="1" points={hexagon} bind:this={progress} />
			</svg>

			<span class="loader-icon" aria-hidden="true"></span>
		</div>

		<p class="loader-caption">HYUNJIN KIM <span>— PORTFOLIO / 2026</span></p>
	</div>
{/if}

<style>
	#initial-loader {
		position: fixed;
		inset: 0;
		z-index: 9999;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 24px;
		background: var(--background);
		color: var(--foreground);
		font-family: sans-serif;
		transition: opacity var(--fade-duration) ease;
	}

	#initial-loader.fading {
		opacity: 0;
		pointer-events: none;
	}

	.loader-symbol {
		position: relative;
		width: 60px;
		height: 60px;
	}

	.loader-symbol svg {
		display: block;
		width: 100%;
		height: 100%;
	}

	.loader-icon {
		position: absolute;
		inset: 0;
		margin: 16px;
		background: var(--loading-bar);
		-webkit-mask: url('/images/parrot.svg') center / contain no-repeat;
		mask: url('/images/parrot.svg') center / contain no-repeat;
	}

	.loader-caption {
		position: absolute;
		bottom: 40px;
		left: 50%;
		transform: translateX(-50%);
		white-space: nowrap;
		font-family: 'Geist Mono', monospace;
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--foreground);
		opacity: 0.45;
	}

	.hexagon-track,
	.hexagon-progress {
		fill: none;
		stroke-linejoin: round;
	}

	.hexagon-track {
		stroke: var(--loading-track);
		stroke-width: 2;
	}

	.hexagon-progress {
		stroke: var(--loading-bar);
		stroke-width: 2;
		stroke-linecap: butt;
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		transition: stroke-dashoffset 200ms ease-out;
	}

	@media (prefers-reduced-motion: reduce) {
		.hexagon-progress,
		#initial-loader {
			transition: none;
		}
	}
</style>
