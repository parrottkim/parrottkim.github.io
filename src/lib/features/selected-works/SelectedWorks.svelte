<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
	import { isScrollLocked, lockScroll } from '#lib/scroll/scroll.ts';
	import { createDeviceRenderer } from './device-renderer';
	import {
		FRONT_PHONE_POSE,
		getProjectIndex,
		getProjectProgress,
		getTitleFill,
		projects
	} from './projects';

	let { model }: { model?: GLTF } = $props();
	let track: HTMLDivElement;
	let label: HTMLSpanElement;
	let canvas: HTMLDivElement;
	let dialog: HTMLDialogElement;
	let activeIndex = $state(0);
	let phonePose = $state.raw(FRONT_PHONE_POSE);
	let titleFill = $state(0);
	let titleCover = $state(0);
	let titleUncovering = $state(false);
	let titleReversing = $state(false);
	let deviceReady = $state(false);
	let selectedProject = $state<(typeof projects)[number] | null>(null);
	let activeProject = $derived(projects[activeIndex]);

	async function openCaseStudy(project: (typeof projects)[number]) {
		selectedProject = project;
		await tick();
		if (!dialog.open) dialog.showModal();
	}

	onMount(() => {
		gsap.registerPlugin(ScrollTrigger);
		const motion = gsap.matchMedia();
		let labelShown = false;

		motion.add('(prefers-reduced-motion: no-preference)', () => {
			let device: ReturnType<typeof createDeviceRenderer>;
			const screens: (HTMLImageElement | undefined)[] = [];
			let enteredAt = 0;
			let transition: gsap.core.Timeline | undefined;
			let releaseScroll: (() => void) | undefined;
			let ready = false;
			let disposed = false;

			function drawDevice() {
				const screen = screens[activeIndex];
				deviceReady = Boolean(device && screen);
				if (device && screen) device.render(screen, phonePose);
			}

			function unlockScroll() {
				const release = releaseScroll;
				releaseScroll = undefined;
				release?.();
			}

			function playTransition(nextIndex: number, progress: number) {
				const direction = Math.sign(nextIndex - activeIndex);
				const tiltDirection = Math.min(activeIndex, nextIndex) % 2 === 0 ? -1 : 1;
				const startPullback = phonePose.pullback;
				const frame = { progress: 0, cover: 0 };

				const duration = 1.25;
				const swapTime = duration / 2;
				const wipeDuration = 0.32;
				const turns = 3;

				titleReversing = direction < 0;
				titleUncovering = false;

				transition = gsap.timeline({
					paused: true,
					onUpdate: () => {
						const arc = Math.sin(Math.PI * frame.progress);

						phonePose =
							frame.progress === 1
								? FRONT_PHONE_POSE
								: {
										angle: direction * turns * 2 * Math.PI * frame.progress,
										lean: tiltDirection * (Math.PI / 12) * arc,
										pitch: (-Math.PI / 24) * arc,
										pullback: startPullback * (1 - frame.progress)
									};

						titleCover = frame.cover;

						drawDevice();
					},
					onComplete: () => {
						enteredAt = progress;
						titleFill = getTitleFill(progress, activeIndex);
						titleCover = 0;
						transition = undefined;
						unlockScroll();
					}
				});

				transition
					.to(
						frame,
						{
							progress: 1,
							duration,
							ease: 'sine.inOut'
						},
						0
					)

					// Outgoing Title
					.to(
						frame,
						{
							cover: 1,
							duration: wipeDuration,
							ease: 'power2.inOut'
						},
						swapTime - wipeDuration
					)

					// Project Swap
					.call(
						() => {
							titleCover = 1;
							activeIndex = nextIndex;
							titleFill = getTitleFill(progress, nextIndex);
							titleUncovering = true;
						},
						[],
						swapTime
					)

					// Incoming Title
					.to(
						frame,
						{
							cover: 0,
							duration: wipeDuration,
							ease: 'power2.inOut'
						},
						swapTime
					);

				releaseScroll = lockScroll();
				transition.play();
			}

			function update(progress: number, animate: boolean) {
				if (transition) return;

				const nextIndex = getProjectIndex(progress);

				if (
					nextIndex !== activeIndex &&
					ready &&
					animate &&
					progress > 0 &&
					progress < 1 &&
					!isScrollLocked()
				) {
					titleFill = getTitleFill(progress, activeIndex);
					playTransition(nextIndex, progress);
					return;
				}

				if (!ready || nextIndex !== activeIndex) {
					enteredAt = progress;
				}

				activeIndex = nextIndex;

				titleFill = getTitleFill(progress, activeIndex);

				const deviceProgress = getProjectProgress(progress, enteredAt, activeIndex);

				phonePose = {
					...FRONT_PHONE_POSE,
					pullback: -0.085 * deviceProgress
				};

				drawDevice();
			}

			const trigger = ScrollTrigger.create({
				trigger: track,
				start: 'top top',
				end: 'bottom bottom',
				onUpdate: (self) => update(self.progress, true),
				onRefresh: (self) => update(self.progress, false)
			});
			update(trigger.progress, false);
			ready = true;

			if (!labelShown) {
				gsap.from(label, {
					autoAlpha: 0,
					y: 12,
					duration: 0.55,
					ease: 'power2.out',
					onComplete: () => {
						labelShown = true;
					},
					scrollTrigger: { trigger: track, start: 'top 82%', once: true }
				});
			}

			const observer = new IntersectionObserver(
				([entry]) => {
					if (!entry?.isIntersecting) return;
					observer.disconnect();
					if (!model) return;
					try {
						device = createDeviceRenderer(canvas, model.scene);
					} catch (error) {
						console.warn('[Selected Work] 3D device unavailable', error);
					}
					if (!device) return;

					for (const [index, project] of projects.entries()) {
						const image = new Image();
						image.src = project.screen;
						void image
							.decode()
							.then(() => {
								if (disposed) return;
								screens[index] = image;
								if (index === activeIndex) drawDevice();
							})
							.catch(() => undefined);
					}
				},
				{ rootMargin: '240px' }
			);
			observer.observe(track);

			return () => {
				disposed = true;
				titleReversing = false;
				observer.disconnect();
				trigger.kill();
				transition?.kill();
				unlockScroll();
				device?.destroy();
				deviceReady = false;
				phonePose = FRONT_PHONE_POSE;
				titleFill = 0;
				titleCover = 0;
				titleUncovering = false;
			};
		});

		return () => motion.revert();
	});
</script>

<section
	id="selected-work"
	class="selected-works portfolio-section page-container"
	aria-labelledby="selected-work-title"
>
	<div class="works-track" bind:this={track} style:--work-transitions={projects.length - 1}>
		<div class="works-stage">
			<h2 id="selected-work-title" class="text-eyebrow">
				<span bind:this={label}>SELECTED WORK</span>
			</h2>
			<div class="showcase">
				<h3
					class="work-title title-wipe"
					class:uncovering={titleUncovering}
					class:reverse={titleReversing}
					style:--title-fill="{titleFill * 100}%"
					style:--title-cover={titleCover}
				>
					{activeProject.title}
				</h3>
				<div
					class="device"
					style:--phone-angle="{phonePose.angle}rad"
					style:--phone-lean="{-phonePose.lean}rad"
					style:--phone-scale={1 / (1 + phonePose.pullback)}
					style:--phone-pitch="{-phonePose.pitch}rad"
					role="img"
					aria-label="{activeProject.title} 모바일 화면"
				>
					<div class="device-canvas" class:ready={deviceReady} bind:this={canvas}></div>
					{#if !deviceReady}
						<div class="device-fallback">
							<div class="device-front">
								<img src={activeProject.screen} alt="" loading="lazy" />
							</div>
							<div class="device-back"></div>
						</div>
					{/if}
				</div>
				<button class="case-link" type="button" onclick={() => openCaseStudy(activeProject)}>
					케이스 스터디 보기 <span aria-hidden="true">↗</span>
				</button>
			</div>
		</div>

		<div class="works-list">
			{#each projects as project (project.screen)}
				<article class="work-summary">
					<h3 class="work-title">{project.title}</h3>
					<img
						src={project.screen}
						alt="{project.title} 모바일 화면"
						loading="lazy"
						width="780"
						height="1688"
					/>
					<button class="case-link" type="button" onclick={() => openCaseStudy(project)}>
						케이스 스터디 보기 <span aria-hidden="true">↗</span>
					</button>
				</article>
			{/each}
		</div>
	</div>

	<dialog
		class="case-dialog"
		bind:this={dialog}
		aria-labelledby="case-study-title"
		data-lenis-prevent
	>
		{#if selectedProject}
			<div class="dialog-header">
				<h2 id="case-study-title" class="work-title">{selectedProject.title}</h2>
				<form method="dialog">
					<button class="case-link" type="submit">닫기</button>
				</form>
			</div>
			<p>{selectedProject.description}</p>
			<p>{selectedProject.details}</p>
			{#if selectedProject.gallery}
				{#each selectedProject.gallery as shot (shot.image)}
					<figure>
						<img src={shot.image} alt="{selectedProject.title} {shot.label} 화면" loading="lazy" />
						<figcaption>{shot.label}</figcaption>
					</figure>
				{/each}
			{:else}
				<img
					class="portrait-shot"
					src={selectedProject.screen}
					alt="{selectedProject.title} 모바일 화면"
				/>
			{/if}
		{/if}
	</dialog>
</section>

<style>
	.selected-works {
		margin-block-start: clamp(3rem, 9vw, 9rem);
	}

	.works-track {
		min-block-size: calc(100svh + var(--work-transitions) * 110svh);
	}

	.works-stage {
		position: sticky;
		inset-block-start: 0;
		display: grid;
		justify-items: center;
		align-content: center;
		gap: clamp(0.65rem, 2.5svh, 1.5rem);
		min-block-size: 100svh;
		padding-block: 1rem;
		text-align: center;
	}

	.works-stage h2 {
		margin: 0;
	}

	.works-stage h2 span {
		display: inline-block;
	}

	.showcase,
	.work-summary {
		display: grid;
		justify-items: center;
		gap: clamp(0.65rem, 2.5svh, 1.5rem);
	}

	.work-title {
		margin: 0;
		font-size: clamp(1.5rem, 4vw, 3.25rem);
		line-height: 1.12;
		letter-spacing: var(--type-lead-tracking);
		font-weight: 700;
	}

	.title-wipe {
		position: relative;
		color: var(--muted);
		clip-path: inset(0 0 0 calc(var(--title-cover) * 100%));
	}

	.title-wipe.uncovering,
	.title-wipe.reverse {
		clip-path: inset(0 calc(var(--title-cover) * 100%) 0 0);
	}

	.title-wipe.reverse.uncovering {
		clip-path: inset(0 0 0 calc(var(--title-cover) * 100%));
	}

	@supports (background-clip: text) {
		.title-wipe {
			background-image: linear-gradient(
				to right,
				var(--accent) var(--title-fill),
				color-mix(in srgb, var(--foreground) 55%, var(--background)) var(--title-fill)
			);
			background-clip: text;
			color: transparent;
		}
	}

	.device {
		position: relative;
		isolation: isolate;
		display: grid;
		place-items: center;
		inline-size: min(82vw, 28rem);
		block-size: min(53svh, 33rem);
		perspective: 900px;
	}

	.device::before,
	.device::after {
		content: '';
		position: absolute;
		z-index: -1;
		pointer-events: none;
		translate: -50% 0;
	}

	.device::before {
		inset-block: -14% -8%;
		inset-inline-start: 50%;
		inline-size: min(92vw, 48rem);
		background: radial-gradient(
			ellipse closest-side,
			color-mix(in srgb, var(--accent) 16%, var(--background)),
			transparent 100%
		);
	}

	.device::after {
		inset-block-end: -1%;
		inset-inline-start: 47%;
		inline-size: 44%;
		block-size: 7%;
		background: radial-gradient(ellipse closest-side, rgb(0 0 0 / 24%), transparent 100%);
	}

	.device-canvas {
		position: absolute;
		inset: 0;
		visibility: hidden;
		pointer-events: none;
	}

	.device-canvas.ready {
		visibility: visible;
	}

	.device-canvas :global(canvas) {
		display: block;
		inline-size: 100%;
		block-size: 100%;
	}

	.device-fallback {
		position: relative;
		block-size: 92%;
		aspect-ratio: 0.475;
		transform: scale(var(--phone-scale)) rotateZ(var(--phone-lean)) rotateX(var(--phone-pitch))
			rotateY(var(--phone-angle));
		transform-style: preserve-3d;
	}

	.device-front,
	.device-back {
		position: absolute;
		inset: 0;
		padding: 0.28rem;
		overflow: hidden;
		border: 1px solid #525551;
		border-radius: min(5svh, 2rem);
		background: #151716;
		backface-visibility: hidden;
	}

	.device-back {
		background: #292b29;
		transform: rotateY(180deg);
	}

	.device-fallback img {
		display: block;
		inline-size: 100%;
		block-size: 100%;
		border-radius: inherit;
		object-fit: cover;
	}

	.case-link {
		display: inline-flex;
		align-items: center;
		gap: 0.6em;
		padding: 0.65rem 1rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--background);
		color: var(--foreground);
		cursor: pointer;
		font-size: 0.875rem;
	}

	.case-link:hover {
		border-color: var(--accent);
		color: var(--accent);
	}

	.works-list {
		display: none;
	}

	.case-dialog {
		inset: 0;
		inline-size: min(48rem, calc(100% - 2rem));
		max-block-size: 86svh;
		margin: auto;
		padding: clamp(1rem, 4vw, 2.5rem);
		overflow: auto;
		overscroll-behavior: contain;
		border: 1px solid var(--border);
		border-radius: 0.75rem;
		background: var(--background);
		color: var(--foreground);
	}

	.case-dialog::backdrop {
		background: rgb(0 0 0 / 55%);
	}

	.dialog-header {
		display: flex;
		align-items: start;
		justify-content: space-between;
		gap: 1rem;
		margin-block-end: 1rem;
	}

	.case-dialog p {
		margin-block: 0.5rem;
		color: var(--muted);
	}

	.case-dialog figure {
		margin-block: 1.5rem 0;
	}

	.case-dialog img {
		margin-inline: auto;
		max-inline-size: 100%;
		border: 1px solid var(--border);
		border-radius: 0.5rem;
	}

	.case-dialog .portrait-shot {
		max-inline-size: min(100%, 20rem);
		margin-block-start: 1.5rem;
	}

	.case-dialog figcaption {
		margin-block-start: 0.375rem;
		color: var(--muted);
		font-size: 0.875rem;
	}

	@media (prefers-reduced-motion: reduce) {
		.works-track,
		.works-stage {
			min-block-size: 0;
		}

		.works-stage {
			position: static;
			padding-block: 0 2rem;
		}

		.showcase {
			display: none;
		}

		.works-list {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
			gap: 3rem 1.5rem;
		}

		.work-summary img {
			inline-size: min(100%, 13rem);
			block-size: auto;
			border-radius: 1rem;
		}
	}
</style>
