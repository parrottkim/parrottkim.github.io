<script lang="ts">
	import { onMount } from 'svelte';
	import { loadResources, models } from '#lib/resources/index.ts';
	import type { DataTexture } from 'three';
	import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
	import About from '#lib/features/about/About.svelte';
	import Hero from '#lib/features/hero/Hero.svelte';
	import Intro from '#lib/features/intro/Intro.svelte';
	import Manifesto from '#lib/features/manifesto/Manifesto.svelte';
	import Principles from '#lib/features/principles/Principles.svelte';
	import SelectedWorks from '#lib/features/selected-works/SelectedWorks.svelte';

	let hero = $state.raw<{ model: GLTF; environment: DataTexture | null; onReady: () => void }>();
	let playIntro = $state(false);
	let principles = $state.raw<ReturnType<typeof Principles>>();

	onMount(() => {
		const loader = document.getElementById('initial-loader');
		const progress = loader?.querySelector<SVGPolygonElement>('.hexagon-progress');

		if (!loader || !progress) return;

		const length = progress.getTotalLength();
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		let disposed = false;
		let finished = false;
		let timedOut = false;

		let revealFrame = 0;
		let removeTimer: ReturnType<typeof setTimeout>;

		progress.style.setProperty('--hexagon-length', `${length}px`);

		const studioController = new AbortController();
		const studioTimeout = setTimeout(() => studioController.abort(), 8000);
		const loading = loadResources(advance, studioController.signal);

		const timeout = setTimeout(() => {
			console.warn('[Loader] 로딩 시간 초과');
			timedOut = true;
			finishIfReady();
		}, 5000);

		function advance(value: number): void {
			if (finished) return;

			progress!.style.strokeDashoffset = `${length * (1 - value)}px`;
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

			progress!.style.strokeDashoffset = '0px';
			const hexagonReady = Promise.allSettled(
				progress!.getAnimations().map((animation) => animation.finished)
			);

			async function reveal() {
				await hexagonReady;
				if (disposed) return;

				// Paint the closed hexagon once before starting the fade.
				revealFrame = requestAnimationFrame(() => {
					revealFrame = requestAnimationFrame(() => {
						loader!.classList.add('hidden');
						playIntro = true;
						removeTimer = setTimeout(() => loader!.remove(), reducedMotion ? 0 : 500);
					});
				});
			}

			if (models.macbook) {
				hero = {
					model: models.macbook,
					environment: loading.studioEnvironment ?? null,
					onReady: () => void reveal()
				};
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
	});
</script>

<svelte:head>
	<title>김현진 | Software Engineer</title>
	<meta name="description" content="소프트웨어 엔지니어 김현진의 포트폴리오" />
</svelte:head>

<main class:loaded={Boolean(hero)}>
	{#if hero}
		<Hero model={hero.model} environment={hero.environment} onReady={hero.onReady} {playIntro} />
		<Intro />
		<Principles bind:this={principles} />
		<SelectedWorks model={models.iphone} preparePreviousStage={() => principles?.prepareReturn()} />
		<Manifesto />
		<About />
	{/if}
</main>

<style>
	main {
		--hero-height: 240svh;
		--principles-gap: clamp(7rem, 12vw, 20rem);
	}

	main.loaded {
		padding-block-end: 12svh;
	}

	@media (prefers-reduced-motion: no-preference) {
		main.loaded {
			min-block-size: calc(var(--hero-height) + 100svh);
		}

		main > :global(.portfolio-section) {
			position: relative;
			z-index: 4;
			opacity: var(--content-reveal, 0);
			pointer-events: var(--content-pointer-events, none);
		}
	}
</style>
