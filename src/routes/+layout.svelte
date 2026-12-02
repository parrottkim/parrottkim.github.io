<script lang="ts">
	import { onMount } from 'svelte';
	import { initializeScroll } from '#lib/scroll/scroll.ts';
	import '../app.css';
	import StarPointer from '#lib/components/pointer/StarPointer.svelte';

	let { children } = $props();

	onMount(initializeScroll);
</script>

{@render children()}
<StarPointer />
