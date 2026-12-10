<script lang="ts">
	import { onMount } from 'svelte';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import { mountAboutHalftone } from './about-halftone';

	let {
		imageBase = '/images/about',
		backgroundSrc
	}: { imageBase?: string; backgroundSrc?: string } = $props();

	let about: HTMLElement;
	let endAnchor: HTMLDivElement;
	let background: HTMLImageElement;
	let halftone: HTMLCanvasElement;
	let lead: HTMLParagraphElement;

	let portrait = $derived(`${imageBase}/subject.webp`);

	onMount(() => {
		const halftoneMotion = mountAboutHalftone(background, halftone);
		const motion = gsap.matchMedia();

		gsap.registerPlugin(ScrollTrigger);

		motion.add('(prefers-reduced-motion: no-preference)', () => {
			const scene = gsap.timeline({
				defaults: { ease: 'sine.inOut' },
				scrollTrigger: {
					trigger: about,
					start: 'top top',
					endTrigger: endAnchor,
					end: 'top top',
					scrub: true
				}
			});

			scene.fromTo(
				about,
				{ '--portrait-progress': 0 },
				{ '--portrait-progress': 1, duration: 38 },
				10
			);

			scene.fromTo(
				about,
				{ '--silhouette-opacity': 1 },
				{ '--silhouette-opacity': 0, duration: 9 },
				48
			);

			scene.fromTo(about, { '--scene-progress': 0 }, { '--scene-progress': 1, duration: 34 }, 51);

			const print = { progress: 0 };

			scene.to(
				print,
				{
					progress: 1,
					duration: 34,
					ease: 'none',
					onUpdate: () => halftoneMotion.render(print.progress)
				},
				'<'
			);

			const wordDuration = 5;

			lead.querySelectorAll<HTMLElement>(':scope > span').forEach((word, index) => {
				const start = 89 + index * wordDuration;

				scene.set(word, { filter: 'url(#about-word-edge)' }, start);

				scene.fromTo(
					word,
					{ opacity: 0 },
					{ opacity: 1, duration: wordDuration, ease: 'none' },
					start
				);

				scene.set(word, { filter: 'none' }, start + wordDuration * 0.4);
			});

			return () => halftoneMotion.render(0);
		});

		return () => {
			motion.revert();
			halftoneMotion.destroy();
		};
	});
</script>

<section id="about" class="about portfolio-section" aria-labelledby="about-title" bind:this={about}>
	<div class="about-scroll-end" data-handoff-start aria-hidden="true" bind:this={endAnchor}></div>

	<div class="about-stage">
		<div class="page-container about-layout">
			<div class="about-media" aria-hidden="true">
				<img
					class="about-background"
					bind:this={background}
					src={backgroundSrc ?? `${imageBase}/background.webp`}
					width="2048"
					height="1152"
					alt=""
				/>

				<canvas class="about-halftone" bind:this={halftone}></canvas>
			</div>

			<div class="about-subject" style:--subject-mask={`url("${portrait}")`} aria-hidden="true">
				<div class="about-silhouette"></div>

				<img class="about-portrait" src={portrait} width="2048" height="1152" alt="" />
			</div>

			<h1 id="about-title" class="about-title">ABOUT ME</h1>

			<div class="about-content">
				<svg class="about-copy-filters" width="0" height="0" aria-hidden="true" focusable="false">
					<defs>
						<filter id="about-word-edge" x="-15%" y="-20%" width="130%" height="140%">
							<feMorphology in="SourceGraphic" operator="dilate" radius="1" result="expanded" />

							<feComposite in="expanded" in2="SourceAlpha" operator="out" />
						</filter>
					</defs>
				</svg>

				<p class="about-lead" bind:this={lead}>
					<span>안녕하세요,</span>
					<span>김현진입니다.</span>
					<br />
					<span>저는</span>
					<span>사용자의</span>
					<span>입장에서</span>
					<span>문제를</span>
					<span>바라보고,</span>
					<span>누구나</span>
					<span>직관적이고</span>
					<span>편리하게</span>
					<span>사용할</span>
					<span>수</span>
					<span>있는</span>
					<span>서비스를</span>
					<span>구현합니다.</span>
				</p>
			</div>
		</div>
	</div>
</section>

<style>
	/* Layout */

	.about-layout {
		position: relative;
		isolation: isolate;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--grid-gap);
		background: var(--background);
	}

	.about-media,
	.about-subject {
		position: relative;
		grid-area: 1 / 1;
		place-self: center;
		inline-size: min(100%, 2048px);
		aspect-ratio: 16 / 9;
	}

	.about-media {
		overflow: clip;
	}

	.about-subject {
		overflow: visible;
		pointer-events: none;
	}

	.about-background,
	.about-halftone,
	.about-portrait,
	.about-silhouette {
		position: absolute;
		inset: 0;
		inline-size: 100%;
		block-size: 100%;
	}

	.about-background,
	.about-portrait {
		display: block;
		object-fit: contain;
	}

	.about-halftone,
	.about-scroll-end {
		display: none;
	}

	.about-silhouette {
		opacity: 0;
		background: var(--foreground);
		-webkit-mask: var(--subject-mask) center / 100% 100% no-repeat;
		mask: var(--subject-mask) center / 100% 100% no-repeat;
		mask-mode: alpha;
	}

	/* Typography */

	.about-title {
		margin: 0;
		font-weight: 700;
	}

	.about-content {
		min-inline-size: 0;
		color: var(--foreground);
	}

	.about-copy-filters {
		position: absolute;
		pointer-events: none;
	}

	.about-lead {
		margin: 0;
		font-size: var(--font-size-h3);
		font-weight: 700;
		line-height: var(--type-h3-leading);
		letter-spacing: var(--type-lead-tracking);
		text-align: start;
		text-indent: 0;
		word-break: keep-all;
	}

	.about-lead > span {
		display: inline-block;
	}

	/* Motion */

	@media (prefers-reduced-motion: no-preference) {
		.about {
			--about-scroll-distance: 230svh;

			position: relative;
			min-block-size: calc(100svh + var(--about-scroll-distance) + var(--handoff-distance, 0px));
		}

		.about-scroll-end {
			display: block;
			position: absolute;
			inset-block-start: var(--about-scroll-distance);
		}

		.about-stage {
			--portrait-bias: min(calc(48rem - 100vw), calc(100svh - 100vw));
			--frame-inset: clamp(0px, var(--portrait-bias), var(--page-gutter));

			position: sticky;
			inset-block-start: 0;
			block-size: 100svh;
			container-type: inline-size;
			overflow: clip;
			background: var(--background);
		}

		.about-layout {
			--scene-width: min(
				calc(min(100cqw, var(--container-width)) - 2 * var(--page-gutter)),
				2048px,
				calc(100svh * 16 / 9)
			);

			--scene-landscape-height: calc(var(--scene-width) * 9 / 16);

			--scene-height: max(
				var(--scene-landscape-height),
				min(
					calc(100svh - 2 * var(--frame-inset)),
					calc(var(--scene-landscape-height) + max(0px, var(--portrait-bias)) * 3)
				)
			);

			--subject-height: max(
				80svh,
				calc(88.13svh - max(0px, var(--portrait-bias))),
				calc(var(--scene-width) * 0.63)
			);

			--subject-start-x: 48%;
			--subject-bottom: 0px;
			--cutout-anchor-x: 30.5%;
			--subject-travel: calc(var(--scene-width) * 0.1912);

			--portrait-hidden: calc((1 - 318 / 1152) * (1 - var(--portrait-progress, 0)));

			block-size: 100%;
			grid-template-rows: minmax(0, 1fr);
			gap: 0;
		}

		.about-media,
		.about-content {
			inline-size: var(--scene-width);
			block-size: var(--scene-height);
			aspect-ratio: auto;
		}

		.about-background,
		.about-halftone {
			object-fit: cover;
		}

		.about-halftone {
			display: block;
			pointer-events: none;
		}

		/* Subject */

		.about-subject {
			position: absolute;
			grid-area: auto;
			inset-block-end: var(--subject-bottom);
			left: var(--subject-start-x);
			block-size: var(--subject-height);
			inline-size: calc(var(--subject-height) * 16 / 9);
			overflow: visible;

			translate: calc(
					-1 * var(--cutout-anchor-x) - var(--subject-travel) * var(--scene-progress, 0)
				)
				0;
		}

		.about-silhouette {
			opacity: var(--silhouette-opacity, 1);
		}

		.about-portrait {
			opacity: min(1, calc(var(--portrait-progress, 0) * 120));

			clip-path: inset(0 0 calc(100% * var(--portrait-hidden)) 0);
		}

		/* Title */

		.about-title {
			--reveal-edge: calc(
				100svh - var(--subject-bottom) - var(--subject-height) * var(--portrait-hidden)
			);

			--title-cut: clamp(0px, calc(var(--reveal-edge) - 50svh + 0.5lh), 100%);

			grid-area: 1 / 1;
			place-self: center;
			z-index: 1;
			color: white;
			mix-blend-mode: difference;
			white-space: nowrap;
			clip-path: inset(var(--title-cut) 0 0);
			pointer-events: none;
		}

		/* Introduction */

		.about-content {
			grid-area: 1 / 1;
			z-index: 2;
			place-self: center;
			box-sizing: border-box;
			padding: var(--grid-gap);
			pointer-events: none;
		}

		.about-lead {
			inline-size: 49%;
			margin-inline-start: auto;
		}

		.about-lead > span {
			opacity: 0;
		}
	}

	/* Responsive Layout */

	@media (max-width: 48rem) {
		.about-lead {
			inline-size: 100%;
			margin-inline-start: 0;
		}
	}
</style>
