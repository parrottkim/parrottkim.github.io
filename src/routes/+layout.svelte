<script lang="ts">
	import { onMount } from 'svelte';
	import { initializeScroll } from '#lib/scroll/scroll.ts';
	import '../app.css';
	import GooeyCursor from '#lib/components/pointer/GooeyCursor.svelte';

	let { children } = $props();

	onMount(initializeScroll);
</script>

{@render children()}
<GooeyCursor />
