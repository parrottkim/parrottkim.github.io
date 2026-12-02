<script lang="ts">
	import { onMount } from 'svelte';
	import { loadResources, models } from '#lib/resources/index.ts';
	import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
	import About from '#lib/features/about/About.svelte';
	import Hero from '#lib/features/hero/Hero.svelte';
	import Intro from '#lib/features/intro/Intro.svelte';
	import Manifesto from '#lib/features/manifesto/Manifesto.svelte';
	import Principles from '#lib/features/principles/Principles.svelte';
	import SelectedWorks from '#lib/features/selected-works/SelectedWorks.svelte';

	let macbook = $state<GLTF | undefined>(undefined);

	onMount(() => {
		const loader = document.getElementById('initial-loader');
		const progress = document.querySelector<SVGPolygonElement>('.hexagon-progress');

		if (!loader || !progress) return;

		let finished = false;

		let hideTimer: ReturnType<typeof setTimeout>;
		let removeTimer: ReturnType<typeof setTimeout>;

		progress.style.setProperty('--progress', '0');

		const timeout = setTimeout(() => {
			console.warn('[Loader] 로딩 시간 초과');
			finish();
		}, 5000);

		function advance(value: number) {
			if (finished) return;

			progress!.style.setProperty('--progress', String(value));
		}

		// 모든 리소스 처리가 끝나면 로딩 화면 종료
		function finish() {
			if (finished) return;

			finished = true;
			clearTimeout(timeout);

			hideTimer = setTimeout(() => {
				loader!.classList.add('hidden');

				removeTimer = setTimeout(() => {
					loader!.remove();
					macbook = models.macbook;
				}, 1000);
			}, 750);
		}

		async function load() {
			try {
				await loadResources(advance);
			} catch (error) {
				console.error('[Loader] 초기화 실패', error);
			} finally {
				finish();

				// 타임아웃 이후 모델 로딩이 완료된 경우
				if (!loader!.isConnected) {
					macbook = models.macbook;
				}
			}
		}

		void load();

		return () => {
			finished = true;
			clearTimeout(timeout);
			clearTimeout(hideTimer);
			clearTimeout(removeTimer);
		};
	});
</script>

<svelte:head>
	<title>김현진 | Software Engineer</title>
	<meta name="description" content="소프트웨어 엔지니어 김현진의 포트폴리오" />
</svelte:head>

<main class:loaded={Boolean(macbook)}>
	{#if macbook}
		<Hero model={macbook} />
		<Intro />
		<Principles />
		<SelectedWorks model={models.iphone} />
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
