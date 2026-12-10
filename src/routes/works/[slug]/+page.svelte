<script lang="ts">
	import CaseStudy from '#lib/features/case-study/CaseStudy.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.project.title} — Case Study</title>
	<meta name="description" content={data.project.details} />
</svelte:head>

<main>
	<CaseStudy project={data.project} />
</main>
