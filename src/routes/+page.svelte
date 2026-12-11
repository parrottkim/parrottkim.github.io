<script lang="ts">
	import { copy, getLocale } from '#lib/locale.ts';
	import { onDestroy, tick, untrack } from 'svelte';
	import { models } from '#lib/resources/index.ts';
	import ConstructionNotice from '#lib/components/ConstructionNotice.svelte';
	import InitialLoader, { type HeroAssets } from '#lib/components/InitialLoader.svelte';
	import SectionHandoff from '#lib/components/transition/SectionHandoff.svelte';
	import BlockTransition from '#lib/components/transition/BlockTransition.svelte';
	import About from '#lib/features/about/About.svelte';
	import Hero from '#lib/features/hero/Hero.svelte';
	import Intro from '#lib/features/intro/Intro.svelte';
	import Manifesto from '#lib/features/manifesto/Manifesto.svelte';
	import Works from '#lib/features/works/Works.svelte';
	import { findProject, getProjectCopy, type Project } from '#lib/data/projects.ts';
	import CaseStudy from '#lib/features/case-study/CaseStudy.svelte';
	import {
		runCaseStudyTransition,
		type TransitionBlock,
		type TransitionSurface
	} from '#lib/navigation/blueprint-transition.ts';
	import { lockScroll } from '#lib/scroll/scroll.ts';
	import { page } from '$app/state';

	let hero = $state.raw<HeroAssets>();
	let playIntro = $state(false);

	let caseStudy = $derived(findProject(page.state.caseStudy));
	let visibleCaseStudy = $state.raw<Project>();
	let closingCaseStudy = false;
	let transitioning = $state(false);
	let destroyed = false;

	type TransitionComponent = {
		getTransitionSurface(): TransitionSurface | undefined;
	};

	let works = $state<TransitionComponent>();
	let worksBlock = $state<TransitionBlock>();
	let detail = $state<TransitionComponent>();

	// page.state is the desired route; visibleCaseStudy is the committed UI.
	$effect(() => {
		const next = caseStudy;
		untrack(() => {
			closingCaseStudy = false;
			if (next !== visibleCaseStudy) void syncCaseStudy();
		});
	});

	async function syncCaseStudy() {
		if (transitioning || destroyed) return;
		transitioning = true;

		try {
			while (!destroyed && caseStudy !== visibleCaseStudy) {
				const next = caseStudy;
				const current = visibleCaseStudy;

				// A detail-to-detail history change keeps the existing dialog.
				if (next && current) {
					visibleCaseStudy = next;
					await tick();
					continue;
				}

				const project = next ?? current;
				if (!project) break;
				const direction = next ? 'forward' : 'back';
				const from = next ? works : detail;

				await runCaseStudyTransition({
					direction,
					projectNumber: project.number,
					from: from?.getTransitionSurface(),
					async swap() {
						if (destroyed) return;
						visibleCaseStudy = next;
						await tick();
						return (next ? detail : works)?.getTransitionSurface();
					}
				});
			}
		} catch (error) {
			console.error('[Case Study Transition]', error);
			if (!destroyed) visibleCaseStudy = caseStudy;
		} finally {
			transitioning = false;
		}
	}

	onDestroy(() => {
		destroyed = true;
	});

	function showCaseStudy(dialog: HTMLDialogElement) {
		const trigger = document.activeElement;
		const unlockScroll = lockScroll();
		dialog.showModal();

		return {
			destroy() {
				dialog.close();
				unlockScroll();
				if (trigger instanceof HTMLElement && trigger.isConnected) {
					trigger.focus({ preventScroll: true });
				}
			}
		};
	}

	function closeCaseStudy() {
		if (transitioning || closingCaseStudy || !caseStudy) return;
		closingCaseStudy = true;
		history.back();
	}
	const locale = getLocale();
	const text = $derived(copy[$locale]);
	const caseStudyCopy = $derived(caseStudy && getProjectCopy(caseStudy, $locale));
	const visibleCaseStudyCopy = $derived(
		visibleCaseStudy && getProjectCopy(visibleCaseStudy, $locale)
	);
</script>

<svelte:head>
	<title>{caseStudyCopy ? `${caseStudyCopy.title} — ${text.caseStudy}` : text.siteTitle}</title>
	<meta name="description" content={caseStudyCopy?.details ?? text.siteDescription} />
</svelte:head>

<InitialLoader onLoad={(assets) => (hero = assets)} onReveal={() => (playIntro = true)} />

<BlockTransition bind:this={worksBlock} />

<main class:loaded={Boolean(hero)}>
	{#if hero && worksBlock}
		<Hero model={hero.model} environment={hero.environment} onReady={hero.onReady} {playIntro} />
		<Intro />
		<SectionHandoff>
			<About backgroundSrc="/images/about/background-leveled.webp" />
			<Works bind:this={works} model={models.iphone} {transitioning} pageBlock={worksBlock} />
		</SectionHandoff>
		<Manifesto />
	{/if}
</main>

{#if visibleCaseStudy}
	<dialog
		use:showCaseStudy
		class="case-study-layer"
		data-lenis-prevent
		aria-label={visibleCaseStudyCopy?.title}
		oncancel={(event) => {
			event.preventDefault();
			closeCaseStudy();
		}}
	>
		<ConstructionNotice />
		<CaseStudy bind:this={detail} project={visibleCaseStudy} onClose={closeCaseStudy} />
	</dialog>
{/if}

<style>
	main.loaded {
		padding-block-end: 12svh;
	}

	.case-study-layer {
		position: fixed;
		inset: 0;
		inline-size: 100%;
		block-size: 100%;
		max-inline-size: none;
		max-block-size: none;
		margin: 0;
		padding: 0;
		border: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scroll-padding-block-start: var(--notice-height);
		background: var(--background);
		color: var(--foreground);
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
