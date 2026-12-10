<script lang="ts">
	import type { Snippet } from 'svelte';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { triggerAtContentTop } from '#lib/scroll/scroll.ts';
	import { createHandoffPrint, handoffPrintEnd } from './handoff-print';

	let { children }: { children: Snippet } = $props();

	function bindSectionHandoff(root: HTMLElement) {
		const start = root.querySelector<HTMLElement>('[data-handoff-start]');
		const end = root.querySelector<HTMLElement>('[data-handoff-end]');
		const stage = root.querySelector<HTMLElement>('.about-stage');
		const background = root.querySelector<HTMLImageElement>('.about-background');
		const portrait = root.querySelector<HTMLImageElement>('.about-portrait');

		if (!start || !end || !stage || !portrait || !background) return;

		gsap.registerPlugin(ScrollTrigger);
		const motion = gsap.matchMedia();

		motion.add('(prefers-reduced-motion: no-preference)', () => {
			const canvas = document.createElement('canvas');
			canvas.className = 'handoff-print';
			canvas.setAttribute('aria-hidden', 'true');
			stage.append(canvas);
			const print = createHandoffPrint(stage, background, portrait, canvas);

			function sync({ progress }: ScrollTrigger) {
				const printing = progress > 0 && progress < handoffPrintEnd;
				root.dataset.phase =
					progress < handoffPrintEnd ? 'about' : progress < 1 ? 'cover' : 'works';
				canvas.hidden = !printing;
				print.render(printing ? progress : 0);

				const coverProgress = Math.max(0, (progress - handoffPrintEnd) / (1 - handoffPrintEnd));
				root.dataset.coverProgress = String(coverProgress);
				root.dispatchEvent(new Event('handoff-progress'));
			}

			const trigger = ScrollTrigger.create({
				trigger: start,
				start: triggerAtContentTop,
				endTrigger: end,
				end: triggerAtContentTop,
				onUpdate: sync,
				onRefresh: sync
			});
			sync(trigger);
			return () => {
				print.destroy();
				canvas.remove();
				delete root.dataset.phase;
				delete root.dataset.coverProgress;
			};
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
			margin-block-start: calc(-1 * var(--page-height) - var(--handoff-distance));
		}

		.section-handoff:global([data-phase='about']) :global(.works-stage) {
			opacity: 0;
			visibility: hidden;
		}

		.section-handoff:global([data-phase='cover']) :global(.works-layout) {
			visibility: hidden;
		}

		.section-handoff:global([data-phase='cover']) :global(.works-stage),
		.section-handoff:global([data-phase='works']) :global(.works-stage) {
			background: var(--background);
		}

		.section-handoff :global(.handoff-print) {
			position: absolute;
			z-index: 3;
			pointer-events: none;
		}
	}
</style>
