<script lang="ts">
	import { copy, resolveLocale, setLocale, type Locale } from '#lib/locale.ts';
	import { getProjectCopy } from '#lib/data/projects.ts';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { writable } from 'svelte/store';
	import { initializeScroll } from '#lib/scroll/scroll.ts';
	import '../app.css';
	import ConstructionNotice from '#lib/components/ConstructionNotice.svelte';
	import GooeyCursor from '#lib/components/pointer/GooeyCursor.svelte';

	let { children } = $props();

	const locale = writable<Locale>('ko');
	setLocale(locale);

	const siteOrigin = 'https://parrottkim.github.io';
	const socialImage = new URL('/images/social/portfolio.png', siteOrigin).href;
	const socialUrl = $derived(new URL(page.url.pathname, siteOrigin).href);
	const socialText = $derived(copy[$locale]);
	const socialProject = $derived(page.data.project && getProjectCopy(page.data.project, $locale));

	onMount(() => {
		const stopScroll = initializeScroll();
		function syncLanguage() {
			const next = resolveLocale(
				navigator.languages.length ? navigator.languages : [navigator.language]
			);
			document.documentElement.lang = next;
			locale.set(next);
		}

		syncLanguage();
		window.addEventListener('languagechange', syncLanguage);
		return () => {
			window.removeEventListener('languagechange', syncLanguage);
			stopScroll();
		};
	});
</script>

<svelte:head>
	<meta
		property="og:title"
		content={socialProject
			? `${socialProject.title} — ${socialText.caseStudy}`
			: socialText.siteTitle}
	/>
	<meta property="og:description" content={socialProject?.details ?? socialText.siteDescription} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={socialUrl} />
	<meta property="og:locale" content={$locale === 'en' ? 'en_US' : 'ko_KR'} />
	<meta property="og:image" content={socialImage} />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="Hyunjin Kim Portfolio — a parrot inside a hexagon." />
</svelte:head>

<ConstructionNotice siteWide />
{@render children()}
<GooeyCursor />
