<script lang="ts">
	import type { Snippet } from 'svelte';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { bindHorizontalScroll, scrollToImmediately } from '#lib/scroll/scroll.ts';

	let { children }: { children: Snippet } = $props();

	function bindSectionHandoff(root: HTMLElement) {
		const start = root.querySelector<HTMLElement>('[data-handoff-start]');
		const end = root.querySelector<HTMLElement>('[data-handoff-end]');
		const incoming = root.querySelector<HTMLElement>('.works-stage');

		if (!start || !end || !incoming) return;

		gsap.registerPlugin(ScrollTrigger);

		const motion = gsap.matchMedia();

		motion.add('(prefers-reduced-motion: no-preference)', () => {
			gsap.fromTo(
				incoming,
				{
					'--works-entry-x': '100%',
					visibility: 'hidden'
				},
				{
					'--works-entry-x': '0%',
					visibility: 'visible',
					ease: 'none',
					scrollTrigger: {
						trigger: start,
						start: 'top top',
						endTrigger: end,
						end: 'top top',
						scrub: true
					}
				}
			);

			return bindHorizontalScroll((delta) => {
				const from = start.getBoundingClientRect().top;
				const to = end.getBoundingClientRect().top;

				if (from > 1 || to < -1) return false;

				const advance = gsap.utils.clamp(from, to, delta);

				if (Math.abs(advance) < 1) return false;

				scrollToImmediately(window.scrollY + advance);

				return true;
			});
		});

		return {
			destroy: () => motion.revert()
		};
	}
</script>

<div class="section-handoff portfolio-section" data-section-handoff use:bindSectionHandoff>
	{@render children()}
</div>

<style>
	@media (prefers-reduced-motion: no-preference) {
		.section-handoff {
			--handoff-distance: 100svh;

			overflow: clip;
		}

		.section-handoff > :global(.works) {
			margin-block-start: calc(-100svh - var(--handoff-distance));
		}

		.section-handoff :global(.works-stage) {
			--works-entry-x: 100%;

			visibility: hidden;
			overflow: clip;
			translate: var(--works-entry-x) 0;
			background: var(--background);
		}
	}
</style>
