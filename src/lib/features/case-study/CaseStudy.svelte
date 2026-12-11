<script lang="ts">
	import { getLocale } from '#lib/locale.ts';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import BlueprintBlock from '#lib/components/blueprint/BlueprintBlock.svelte';
	import BlockTransition from '#lib/components/transition/BlockTransition.svelte';
	import {
		createBlueprintSurface,
		type BlueprintFrame,
		type TransitionBlock,
		type TransitionSurface
	} from '#lib/navigation/blueprint-transition.ts';
	import { getProjectCopy, projectTotal, type Project } from '#lib/data/projects.ts';

	let {
		project,
		onClose
	}: {
		project: Project;
		onClose?: () => void;
	} = $props();

	let article: HTMLElement;
	let pageBlock: TransitionBlock;
	let pageSurface: TransitionSurface | undefined;

	export function getTransitionSurface() {
		return pageSurface;
	}

	let pageTransition = $state.raw<BlueprintFrame | null>(null);
	let blueprintArt = $derived(pageTransition !== null);

	onMount(() => {
		if (!onClose) return;
		pageSurface = createBlueprintSurface({
			target: article,
			block: pageBlock,
			setFrame: (frame) => (pageTransition = frame)
		});
		return () => {
			pageSurface?.dispose();
			pageSurface = undefined;
		};
	});
	const locale = getLocale();
	const projectCopy = $derived(getProjectCopy(project, $locale));
</script>

<article class="case-study" bind:this={article}>
	<div class="case-study-header section-header page-container">
		<BlueprintBlock variant="outline" showArt={blueprintArt}>
			{#if onClose}
				<button class="case-study-return text-button text-eyebrow" type="button" onclick={onClose}>
					<span aria-hidden="true">←</span>
					SELECTED WORKS
				</button>
			{:else}
				<a class="case-study-return text-button text-eyebrow" href={resolve('/')}>
					<span aria-hidden="true">←</span>
					SELECTED WORKS
				</a>
			{/if}
		</BlueprintBlock>

		<BlueprintBlock variant="outline" showArt={blueprintArt}>
			<span class="case-study-project-number text-eyebrow">
				{project.number} / {projectTotal}
			</span>
		</BlueprintBlock>
	</div>

	<BlueprintBlock variant="ruler" showArt={blueprintArt}>
		<div class="works-footer-rule" aria-hidden="true"></div>
	</BlueprintBlock>

	<header class="case-study-overview">
		<h3>{projectCopy.title}</h3>
	</header>

	<BlockTransition bind:this={pageBlock} />
</article>
