<script lang="ts">
	import './about.css';
	import { onMount } from 'svelte';
	import { gsap } from 'gsap';
	import { triggerAtContentTop } from '#lib/scroll/scroll.ts';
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
	let title: HTMLHeadingElement;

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
					start: triggerAtContentTop,
					endTrigger: endAnchor,
					end: triggerAtContentTop,
					scrub: true
				}
			});

			scene.fromTo(title, { opacity: 1 }, { opacity: 0, duration: 24 }, 10);

			const photoRevealStart = 51;
			const photoRevealDuration = 34;
			scene.fromTo(
				about,
				{ '--scene-progress': 0 },
				{ '--scene-progress': 1, duration: photoRevealDuration },
				photoRevealStart
			);

			const print = {
				entry: 0,
				progress: 0
			};

			const renderPrint = () => {
				halftoneMotion.render(print.progress, print.entry);
			};

			// Halftone Entry
			scene.to(
				print,
				{
					entry: 1,
					duration: 12,
					ease: 'none',
					onUpdate: renderPrint
				},
				0
			);

			// Halftone to Photograph
			scene.to(
				print,
				{
					progress: 1,
					duration: photoRevealDuration,
					ease: 'none',
					onUpdate: renderPrint
				},
				photoRevealStart
			);

			scene.fromTo(
				lead.querySelectorAll(':scope > span'),
				{ opacity: 0 },
				{ opacity: 1, duration: 7, stagger: { amount: 68 }, ease: 'sine.out' },
				89
			);

			return () => halftoneMotion.render(0, 0);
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

			<div class="about-subject" aria-hidden="true">
				<img class="about-portrait" src={portrait} width="2048" height="1152" alt="" />
			</div>

			<h1 id="about-title" class="about-title" bind:this={title}>ABOUT ME</h1>

			<div class="about-content">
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
