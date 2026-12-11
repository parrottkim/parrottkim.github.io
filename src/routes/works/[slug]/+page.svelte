<script lang="ts">
	import { copy, getLocale } from '#lib/locale.ts';
	import { getProjectCopy } from '#lib/data/projects.ts';
	import CaseStudy from '#lib/features/case-study/CaseStudy.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const locale = getLocale();
	const text = $derived(copy[$locale]);
	const projectCopy = $derived(getProjectCopy(data.project, $locale));
</script>

<svelte:head>
	<title>{projectCopy.title} — {text.caseStudy}</title>
	<meta name="description" content={projectCopy.details} />
</svelte:head>

<main>
	<CaseStudy project={data.project} />
</main>
