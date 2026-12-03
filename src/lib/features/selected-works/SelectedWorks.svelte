<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
	import {
		bindScrollInput,
		isScrollLocked,
		lockScroll,
		scrollToImmediately
	} from '#lib/scroll/scroll.ts';
	import { createDeviceRenderer } from './device-renderer';
	import {
		coverTrails,
		addCoverArrival,
		addCoverExit,
		measureCoverTypography
	} from './works-cover';
	import {
		FRONT_PHONE_POSE,
		getFeaturedStack,
		getProjectIndex,
		getProjectPullback,
		projects,
		type PhonePose
	} from './projects';

	let {
		model,
		preparePreviousStage
	}: {
		model?: GLTF;
		preparePreviousStage?: () => { position: number; enter: () => void } | undefined;
	} = $props();

	// Layout
	let track: HTMLDivElement;
	let entryEnd: HTMLDivElement;

	// Cover
	let cover: HTMLDivElement;
	let coverBackground: HTMLDivElement;
	let waveInk: SVGGElement;
	let coverType: HTMLDivElement;
	let coverCue: HTMLParagraphElement;

	// Showcase
	let sectionTitle: HTMLHeadingElement;
	let projectIndex: HTMLSpanElement;
	let deviceStage: HTMLDivElement;
	let canvas: HTMLDivElement;
	let projectTitle: HTMLHeadingElement;
	let projectMeta: HTMLDivElement;
	let caseStudyButton: HTMLButtonElement;
	let progressBar: HTMLDivElement;

	// Case Study
	let dialog: HTMLDialogElement;

	// Project State
	const coverTitle = 'SELECTED WORKS.';
	const lastProjectIndex = projects.length - 1;
	let activeIndex = $state(0);
	let workProgress = $state(0);
	let selectedProject = $state<(typeof projects)[number] | null>(null);

	// Device State
	let deviceReady = $state(false);
	let phonePose = $state.raw(FRONT_PHONE_POSE);
	let entryPose = $state.raw<PhonePose | null>(null);

	// Title Animation State
	let titleCover = $state(0);
	let titleUncovering = $state(false);
	let titleReversing = $state(false);

	// Derived State
	let activeProject = $derived(projects[activeIndex]);
	let featuredStack = $derived(getFeaturedStack(activeProject.stack));
	let metaTagDelay = $derived(0.5 / Math.max(1, featuredStack.length));
	let displayedPose = $derived(entryPose ?? phonePose);

	async function openCaseStudy(project: (typeof projects)[number]) {
		selectedProject = project;
		await tick();
		if (!dialog.open) dialog.showModal();
	}

	onMount(() => {
		gsap.registerPlugin(ScrollTrigger);
		const motion = gsap.matchMedia();

		motion.add('(prefers-reduced-motion: no-preference)', () => {
			let device: ReturnType<typeof createDeviceRenderer>;
			const screens: (HTMLImageElement | undefined)[] = [];
			let enteredAt = 0;
			let transition: gsap.core.Timeline | undefined;
			let releaseScroll: (() => void) | undefined;
			let ready = false;
			let disposed = false;
			const deviceReveal = { progress: 0 };
			let solidOpacity = 0;

			function drawDevice() {
				const screen = screens[activeIndex];
				// The outline does not depend on a decoded project screenshot.
				deviceReady = Boolean(device);
				device?.render(screen, entryPose ?? phonePose, {
					solidOpacity,
					outlineProgress: deviceReveal.progress
				});
				// The CSS fallback uses the same reveal state if WebGL is unavailable.
				deviceStage.style.setProperty('--device-render-opacity', String(solidOpacity));
				deviceStage.style.setProperty('--cover-outline-progress', String(deviceReveal.progress));
			}

			function unlockScroll() {
				const release = releaseScroll;
				releaseScroll = undefined;
				release?.();
			}

			function addProjectDetailsArrival(
				timeline: gsap.core.Timeline,
				titleStart: number,
				immediateRender: boolean
			) {
				timeline
					.fromTo(
						projectMeta,
						{ '--meta-reveal': 0 },
						{ '--meta-reveal': 1, duration: 0.28, ease: 'none', immediateRender },
						titleStart + 0.2
					)
					.fromTo(
						caseStudyButton,
						{ autoAlpha: 0, y: 7 },
						{ autoAlpha: 1, y: 0, duration: 0.18, ease: 'sine.out', immediateRender },
						titleStart + 0.42
					);
			}

			function playTransition(nextIndex: number, progress: number) {
				const direction = Math.sign(nextIndex - activeIndex);
				const tiltDirection = Math.min(activeIndex, nextIndex) % 2 === 0 ? -1 : 1;
				const startPullback = phonePose.pullback;
				const endPullback = getProjectPullback(progress, progress, nextIndex);
				const endPose = { ...FRONT_PHONE_POSE, pullback: endPullback };
				const frame = { progress: 0, cover: 0, barProgress: workProgress };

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
								? endPose
								: {
										angle: direction * turns * 2 * Math.PI * frame.progress,
										lean: tiltDirection * (Math.PI / 12) * arc,
										pitch: (-Math.PI / 24) * arc,
										pullback: startPullback + (endPullback - startPullback) * frame.progress
									};

						titleCover = frame.cover;
						workProgress = frame.barProgress;

						drawDevice();
					},
					onComplete: () => {
						enteredAt = progress;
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
					.to(frame, { barProgress: progress, duration: 0.25, ease: 'sine.out' }, 0)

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
					.to(caseStudyButton, { autoAlpha: 0, y: 7, duration: 0.14 }, swapTime - 0.19)
					.to(projectMeta, { '--meta-reveal': 0, duration: 0.16, ease: 'none' }, swapTime - 0.16)

					// Project Swap
					.call(
						() => {
							titleCover = 1;
							activeIndex = nextIndex;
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
				addProjectDetailsArrival(transition, swapTime, false);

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
					playTransition(nextIndex, progress);
					return;
				}

				if (!ready || nextIndex !== activeIndex) {
					enteredAt = progress;
				}

				activeIndex = nextIndex;
				workProgress = progress;

				phonePose = {
					...FRONT_PHONE_POSE,
					pullback: getProjectPullback(progress, enteredAt, activeIndex)
				};

				drawDevice();
			}

			const coverElements = {
				cover,
				coverBackground,
				waveInk,
				coverType,
				coverCue,
				deviceReveal,
				redrawDevice: drawDevice
			};
			const measureTypography = () => measureCoverTypography(coverElements);
			const typographyResize = new ResizeObserver(measureTypography);
			typographyResize.observe(coverType);
			typographyResize.observe(cover);
			measureTypography();
			void document.fonts.ready.then(() => {
				if (!disposed) measureTypography();
			});
			let projectTrigger: ScrollTrigger | undefined;
			const entryTimeline = gsap.timeline({ paused: true });
			const easeCoverTurn = gsap.parseEase('sine.inOut');
			const firstProjectStart = 0.45;

			addCoverExit(entryTimeline, coverElements)
				.fromTo(
					[sectionTitle, projectIndex, projectTitle],
					{ autoAlpha: 0, y: 12 },
					{ autoAlpha: 1, y: 0, duration: 0.26, ease: 'sine.out' },
					firstProjectStart
				)
				.fromTo(
					progressBar,
					{ autoAlpha: 0 },
					{ autoAlpha: 1, duration: 0.18, ease: 'sine.out' },
					firstProjectStart
				);
			addProjectDetailsArrival(entryTimeline, firstProjectStart, true);

			// Scroll reaches a boundary; the animations themselves run in real time.
			const arrival = gsap.timeline({ paused: true });
			// Keep the finished cover legible in either direction.
			addCoverArrival(arrival, coverElements)
				.fromTo(
					deviceStage,
					{ autoAlpha: 0 },
					{ autoAlpha: 1, duration: 0.28, ease: 'sine.out' },
					0.14
				)
				.to({}, { duration: 0.55 });

			let phase: 'before' | 'arriving' | 'cover' | 'projects' | 'leaving' = 'before';
			let releaseCoverScroll: (() => void) | undefined;
			let coverReturnTween: gsap.core.Tween | undefined;
			let consumeUntilNewGesture = false;
			let entryTrigger: ScrollTrigger;

			function releaseCover() {
				const release = releaseCoverScroll;
				releaseCoverScroll = undefined;
				release?.();
			}

			function holdCover(position: number) {
				releaseCoverScroll ??= lockScroll();
				coverInput.consumeGesture();
				scrollToImmediately(position);
			}

			function scrubCover(progress: number) {
				entryTimeline.progress(progress, true);

				const turnEnd = 0.82;
				const turn = easeCoverTurn(Math.min(1, progress / turnEnd));
				const reveal = easeCoverTurn(Math.max(0, (progress - turnEnd) / (1 - turnEnd)));

				entryPose = progress < 1 ? { ...FRONT_PHONE_POSE, angle: -Math.PI * (1 - turn) } : null;

				solidOpacity = reveal;

				drawDevice();
			}

			function enterCover() {
				if (phase !== 'before' || isScrollLocked()) return;
				measureTypography();
				phase = 'arriving';
				holdCover(entryTrigger.start);
				scrubCover(0);
				update(0, false);
				arrival.play(0);
			}

			function leaveCover() {
				if (phase !== 'cover' || isScrollLocked()) return;
				phase = 'leaving';
				holdCover(entryTrigger.start);
				scrubCover(0);
				arrival.reverse();
			}

			function finishCover(nextPhase: 'before' | 'cover') {
				phase = nextPhase;
				consumeUntilNewGesture = true;
				coverInput.consumeGesture();
				releaseCover();
			}

			arrival.eventCallback('onComplete', () => {
				finishCover('cover');
			});
			arrival.eventCallback('onReverseComplete', () => {
				const previousStage = preparePreviousStage?.();
				const position = { y: window.scrollY };
				let target = previousStage?.position;
				if (target === undefined) {
					const bounds = track.parentElement?.previousElementSibling?.getBoundingClientRect();
					if (!bounds) {
						finishCover('before');
						return;
					}
					target = Math.max(0, position.y + bounds.top + (bounds.height - window.innerHeight) / 2);
				}

				coverReturnTween = gsap.to(position, {
					y: target,
					duration: 0.38,
					ease: 'sine.inOut',
					onUpdate: () => scrollToImmediately(position.y),
					onComplete: () => {
						coverReturnTween = undefined;
						finishCover('before');
						previousStage?.enter();
					}
				});
			});
			const coverInput = bindScrollInput({
				onNewGesture() {
					consumeUntilNewGesture = false;
				},
				handleDirection(direction) {
					if (disposed || !ready) return false;
					if (phase === 'arriving' || phase === 'leaving' || consumeUntilNewGesture) return true;
					if (phase === 'cover' && direction < 0 && window.scrollY <= entryTrigger.start + 1) {
						leaveCover();
						return true;
					}
					return false;
				},
				getBoundary(delta) {
					if (disposed || !ready || isScrollLocked() || consumeUntilNewGesture) return;
					const y = window.scrollY;
					const { start, end } = entryTrigger;
					if (phase === 'before' && delta > 0 && y < end && y + delta >= start) {
						return { position: Math.max(start, y), stop: enterCover };
					}
					if (phase === 'cover' && delta < 0 && y >= start - 2 && y + delta <= start) {
						return { position: start, stop: leaveCover };
					}
				}
			});

			function restoreEntry(progress: number) {
				// Restore a saved/deep-linked scroll position without replaying or locking.
				const coverVisible = progress > 0 || phase === 'cover';
				phase = progress >= 1 ? 'projects' : coverVisible ? 'cover' : 'before';
				arrival.pause().progress(coverVisible ? 1 : 0, true);
				scrubCover(progress);
			}

			entryTrigger = ScrollTrigger.create({
				trigger: track,
				start: 'top top',
				endTrigger: entryEnd,
				end: 'top top',
				onUpdate: (self) => {
					if (!ready || isScrollLocked()) return;
					if (phase === 'before') {
						if (self.direction > 0 && self.progress > 0) enterCover();
						return;
					}

					if (phase === 'projects' && self.progress < 1) {
						phase = 'cover';
						update(0, false);
					}
					scrubCover(self.progress);
					if (self.progress >= 1) phase = 'projects';
				},
				onLeaveBack: leaveCover,
				onRefresh: (self) => {
					if (!ready || phase === 'arriving' || phase === 'leaving') return;
					restoreEntry(self.progress);
					measureTypography();
				}
			});
			restoreEntry(entryTrigger.progress);

			function syncProject(progress: number, animate: boolean) {
				if (phase === 'projects') update(progress, animate);
			}

			projectTrigger = ScrollTrigger.create({
				trigger: entryEnd,
				start: 'top top',
				endTrigger: track,
				end: 'bottom bottom',
				onUpdate: (self) => syncProject(self.progress, true),
				onRefresh: (self) => syncProject(self.progress, false)
			});
			update(entryTrigger.progress >= 1 ? projectTrigger.progress : 0, false);
			ready = true;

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
					drawDevice();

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
				typographyResize.disconnect();
				coverInput.destroy();
				coverReturnTween?.kill();
				releaseCover();
				entryTrigger.kill();
				projectTrigger?.kill();
				arrival.kill();
				entryTimeline.kill();
				transition?.kill();
				unlockScroll();
				device?.destroy();
				deviceReady = false;
				deviceStage.style.removeProperty('--device-render-opacity');
				deviceStage.style.removeProperty('--cover-outline-progress');
				entryPose = null;
				phonePose = FRONT_PHONE_POSE;
				workProgress = 0;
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
	<div class="works-track" bind:this={track} style:--work-transitions={lastProjectIndex}>
		<div class="works-entry-anchor" bind:this={entryEnd} aria-hidden="true"></div>
		<div class="works-stage">
			<div class="works-cover" bind:this={cover} aria-hidden="true">
				<div class="works-cover-background" bind:this={coverBackground}></div>
				<svg class="works-cover-waves" viewBox="0 0 1600 900" preserveAspectRatio="none">
					<defs>
						<linearGradient
							id="works-wave-ink"
							gradientUnits="userSpaceOnUse"
							x1="0"
							y1="0"
							x2="1600"
							y2="0"
						>
							<stop offset="0" stop-opacity=".12" />
							<stop offset=".32" stop-opacity=".22" />
							<stop offset=".58" stop-opacity=".8" />
							<stop offset=".77" stop-opacity="1" />
							<stop offset="1" stop-opacity=".2" />
						</linearGradient>
					</defs>
					<g bind:this={waveInk} fill="none">
						{#each coverTrails as trail (trail.d)}
							<g data-cover-trail>
								<path
									d={trail.d}
									pathLength="100"
									stroke="url(#works-wave-ink)"
									stroke-width={trail.width}
									opacity={trail.opacity}
									stroke-dasharray="100 101"
									stroke-dashoffset="100"
								/>
								<path
									class="works-cover-wave-head"
									d={trail.d}
									pathLength="100"
									stroke-width={trail.width + 0.45}
									opacity={Math.min(1, trail.opacity + 0.26)}
									stroke-dasharray="3.8 103.8"
									stroke-dashoffset="3.8"
								/>
							</g>
						{/each}
					</g>
				</svg>
				<div class="works-cover-layout">
					<div class="works-cover-type" bind:this={coverType}>
						{#each [0, 1, 2] as row (row)}
							<div class="works-cover-line" class:is-outline={row !== 0} data-cover-line>
								<div class="works-cover-text">
									{#each Array.from(coverTitle) as char, index (index)}<span
											class="works-cover-char"
											data-cover-layout={index}
											data-cover-glyph={row === 0 ? index : undefined}>{char}</span
										>{/each}<span class="works-cover-baseline" data-cover-baseline></span>
								</div>
								{#if row !== 0}
									<svg
										class="works-cover-outline-art"
										data-cover-outline
										width="100%"
										height="100%"
										aria-hidden="true"
									>
										<defs>
											<mask
												id={'works-outline-' + row}
												maskUnits="userSpaceOnUse"
												maskContentUnits="userSpaceOnUse"
												x="-4"
												y="-4"
												width="110%"
												height="150%"
											>
												<g fill="none" stroke="white" stroke-width="2" stroke-linejoin="round">
													{#each Array.from(coverTitle) as char, index (index)}
														<text data-cover-glyph={index} class="works-cover-mask-glyph"
															>{char}</text
														>
													{/each}
												</g>
												<g fill="black" stroke="none">
													{#each Array.from(coverTitle) as char, index (index)}
														<text data-cover-glyph={index} class="works-cover-mask-glyph"
															>{char}</text
														>
													{/each}
												</g>
											</mask>
										</defs>
										<rect
											x="-4"
											y="-4"
											width="110%"
											height="150%"
											fill="currentColor"
											fill-opacity={row === 1 ? 0.55 : 0.32}
											mask={'url(#works-outline-' + row + ')'}
										/>
									</svg>
								{/if}
							</div>
						{/each}
					</div>
				</div>
			</div>
			<div class="works-layout">
				<div class="works-header">
					<h2 id="selected-work-title" class="works-heading text-eyebrow" bind:this={sectionTitle}>
						SELECTED WORKS.
					</h2>
					<span class="works-project-number text-eyebrow" bind:this={projectIndex}>
						{String(activeIndex + 1).padStart(2, '0')}
						/
						{String(projects.length).padStart(2, '0')}
					</span>
					<div
						class="works-progress"
						bind:this={progressBar}
						style:--progress={workProgress}
						role="progressbar"
						aria-label="프로젝트 탐색 진행률"
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={Math.round(workProgress * 100)}
					></div>
				</div>

				<div class="works-showcase">
					<div
						class="works-device"
						bind:this={deviceStage}
						style:--phone-angle="{displayedPose.angle}rad"
						style:--phone-lean="{-displayedPose.lean}rad"
						style:--phone-scale={1 / (1 + displayedPose.pullback)}
						style:--phone-pitch="{-displayedPose.pitch}rad"
						role="img"
						aria-label={entryPose ? '아이폰 목업' : `${activeProject.title} 모바일 화면`}
					>
						<div class="works-device-shadow" aria-hidden="true"></div>
						<div class="works-device-canvas" class:is-ready={deviceReady} bind:this={canvas}></div>
						{#if !deviceReady}
							<div class="works-device-fallback">
								<div class="works-device-front">
									<img src={activeProject.screen} alt="" loading="lazy" />
								</div>
								<div class="works-device-back"></div>
							</div>
						{/if}
					</div>

					<div class="works-project-info">
						<h3
							class="works-title works-title-animated"
							bind:this={projectTitle}
							class:clip-from-right={titleUncovering !== titleReversing}
							style:--title-cover={titleCover}
						>
							{activeProject.title}
						</h3>

						<div class="works-project-meta" bind:this={projectMeta}>
							{#each featuredStack as tech, index (index)}
								<span style:--tag-delay={index * metaTagDelay}>{tech}</span>
							{/each}

							<span style:--tag-delay={featuredStack.length * metaTagDelay}
								>{activeProject.year}</span
							>
						</div>
						<button
							class="works-case-button"
							bind:this={caseStudyButton}
							type="button"
							onclick={() => openCaseStudy(activeProject)}
						>
							케이스 스터디 보기 <span aria-hidden="true">↗</span>
						</button>
					</div>
				</div>
			</div>

			<p class="works-cover-cue text-eyebrow" bind:this={coverCue} aria-hidden="true">
				SCROLL TO EXPLORE ↓
			</p>
		</div>

		<div class="works-list">
			{#each projects as project (project.screen)}
				<article class="works-project-summary">
					<h3 class="works-title">{project.title}</h3>
					<img
						src={project.screen}
						alt="{project.title} 모바일 화면"
						loading="lazy"
						width="780"
						height="1688"
					/>
					<button class="works-case-button" type="button" onclick={() => openCaseStudy(project)}>
						케이스 스터디 보기 <span aria-hidden="true">↗</span>
					</button>
				</article>
			{/each}
		</div>
	</div>

	<dialog
		class="works-case-dialog"
		bind:this={dialog}
		aria-label={selectedProject?.title}
		data-lenis-prevent
	>
		<!-- {#if selectedProject}
			<div class="works-case-header">
				<h2 id="case-study-title" class="works-title">{selectedProject.title}</h2>
				<form method="dialog">
					<button class="works-case-button" type="submit">닫기</button>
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
					class="works-case-portrait"
					src={selectedProject.screen}
					alt="{selectedProject.title} 모바일 화면"
				/>
			{/if}
		{/if} -->
	</dialog>
</section>

<style>
	.selected-works {
		margin-block-start: clamp(3rem, 9vw, 9rem);
	}

	.works-track {
		--works-entry-length: clamp(32rem, 100svh, 68rem);
		position: relative;
		min-block-size: calc(100svh + var(--works-entry-length) + var(--work-transitions) * 110svh);
	}

	.works-entry-anchor {
		position: absolute;
		inset-block-start: var(--works-entry-length);
		inset-inline-start: 0;
	}

	.works-stage {
		--works-content-width: 38rem;
		position: sticky;
		inset-block-start: 0;
		display: grid;
		place-items: center;
		min-block-size: 100svh;
		padding-block: max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-bottom));
		text-align: center;
	}

	.works-cover {
		position: absolute;
		z-index: 1;
		inset-block: 0;
		inset-inline-start: 50%;
		display: grid;
		place-items: center;
		inline-size: 100vw;
		overflow: clip;
		pointer-events: none;
		translate: -50% 0;
	}

	.works-cover-background {
		position: absolute;
		inset: 0;
		background: var(--background);
	}

	.works-cover-waves {
		position: absolute;
		inset: 0;
		inline-size: 100%;
		block-size: 108%;
	}

	.works-cover-waves stop {
		stop-color: var(--accent);
	}

	.works-cover-waves path {
		vector-effect: non-scaling-stroke;
	}

	.works-cover-wave-head {
		stroke: color-mix(in srgb, var(--accent) 58%, var(--foreground));
		stroke-linecap: round;
	}

	.works-cover-layout {
		position: relative;
		display: grid;
		place-items: center;
		inline-size: min(calc(100% - 2 * var(--page-gutter)), var(--works-content-width));
	}

	.works-cover-type {
		display: grid;
		inline-size: max-content;
		color: var(--foreground);
		font-family: var(--font-display);
		font-size: clamp(1.4rem, min(6vw, 5svh), 3.5rem);
		font-weight: 900;
		line-height: 0.88;
		letter-spacing: -0.035em;
		text-align: center;
	}

	.works-cover-line {
		position: relative;
		display: grid;
	}

	.works-cover-line:first-child {
		z-index: 1;
	}

	.works-cover-text {
		inline-size: max-content;
		white-space: nowrap;
	}

	.works-cover-char {
		display: inline-block;
		white-space: pre;
		opacity: 0;
	}

	.works-cover-baseline {
		display: inline-block;
		inline-size: 0;
		block-size: 0;
		vertical-align: baseline;
	}

	.works-cover-line.is-outline .works-cover-text {
		visibility: hidden;
	}

	.works-cover-outline-art {
		position: absolute;
		inset: 0;
		overflow: visible;
		font: inherit;
		letter-spacing: inherit;
	}

	.works-cover-mask-glyph {
		opacity: 0;
	}

	.works-cover-cue {
		position: absolute;
		z-index: 3;
		inset-block-end: max(clamp(2.5rem, 6svh, 4rem), env(safe-area-inset-bottom));
		inset-inline-start: 50%;
		inline-size: max-content;
		margin: 0;
		opacity: 0;
		translate: -50% 0;
		pointer-events: none;
	}

	.works-layout {
		display: grid;
		inline-size: min(100%, var(--works-content-width));
		row-gap: clamp(1.5rem, 5.5svh, 3.75rem);
	}

	.works-header {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: baseline;
		gap: 0.75rem 1rem;
		text-align: start;
	}

	.works-heading {
		margin: 0;
	}

	.works-showcase {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-areas: 'device' 'info';
		place-items: center;
		row-gap: clamp(1rem, 3.2svh, 1.75rem);
	}

	.works-title {
		margin: 0;
		color: var(--foreground);
		font-size: clamp(1.5rem, 4vw, 3.25rem);
		line-height: 1.12;
		letter-spacing: var(--type-lead-tracking);
		font-weight: 700;
	}

	.works-project-info {
		grid-area: info;
		display: grid;
		justify-items: center;
		inline-size: 100%;
		row-gap: clamp(0.75rem, 1.8svh, 1rem);
		text-align: center;
	}

	.works-project-meta {
		display: flex;
		justify-content: center;
		flex-wrap: wrap;
		gap: 0.375rem;
	}

	.works-project-meta span {
		--tag-reveal: clamp(0, calc((var(--meta-reveal, 1) - var(--tag-delay)) * 2), 1);
		padding: 0.2rem 0.375rem;
		background: color-mix(in srgb, var(--foreground) 5%, var(--background));
		border-radius: 2px;
		color: var(--muted);
		font-size: 0.75rem;
		line-height: 1.4;
		opacity: var(--tag-reveal);
		translate: 0 calc((1 - var(--tag-reveal)) * 0.375rem);
	}

	.works-title-animated {
		position: relative;
		font-size: clamp(2rem, 8vw, 3rem);
		clip-path: inset(0 0 0 calc(var(--title-cover) * 100%));
	}

	.works-title-animated.clip-from-right {
		clip-path: inset(0 calc(var(--title-cover) * 100%) 0 0);
	}

	.works-device {
		grid-area: device;
		position: relative;
		/* The device enters in front of the fading wave layer. */
		z-index: 2;
		isolation: isolate;
		display: grid;
		place-items: center;
		inline-size: min(100%, 82vw, 28rem);
		block-size: min(49svh, 29rem);
		perspective: 900px;
	}

	.works-device::before,
	.works-device-shadow {
		position: absolute;
		z-index: -1;
		opacity: var(--device-render-opacity, 1);
		pointer-events: none;
	}

	.works-device::before {
		content: '';
		inset-block: -14% -8%;
		inset-inline-start: 50%;
		inline-size: min(114%, 92vw);
		translate: -50% 0;
		background: radial-gradient(
			ellipse closest-side,
			color-mix(in srgb, var(--accent) 16%, var(--background)),
			transparent 100%
		);
	}

	.works-device-shadow {
		inset-block-start: 98%;
		inset-inline-start: 50%;
		inline-size: 44%;
		block-size: 7%;
		translate: -50% -50%;
		/* The soft shadow needs more spread for the small scroll zoom to read. */
		scale: max(var(--phone-scale), calc(1 + (var(--phone-scale) - 1) * 3));
		background: radial-gradient(
			ellipse closest-side,
			rgb(0 0 0 / 24%),
			rgb(0 0 0 / 10%) 48%,
			transparent 100%
		);
	}

	.works-device-canvas {
		position: absolute;
		inset: 0;
		visibility: hidden;
		pointer-events: none;
	}

	.works-device-canvas.is-ready {
		visibility: visible;
	}

	.works-device-canvas :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		inline-size: 100%;
		block-size: 100%;
	}

	.works-device-fallback {
		--fallback-frame: linear-gradient(145deg, #fcfdff, #b9bfc8 42%, #f2f4f7 69%, #a5adb7);
		--fallback-edge: #a9b0ba;
		--fallback-back: #f4f5f8;
		position: relative;
		block-size: 80%;
		aspect-ratio: 0.475;
		transform: scale(var(--phone-scale)) rotateZ(var(--phone-lean)) rotateX(var(--phone-pitch))
			rotateY(var(--phone-angle));
		transform-style: preserve-3d;
	}

	:global([data-theme='dark']) .works-device-fallback {
		--fallback-frame: #151716;
		--fallback-edge: #525551;
		--fallback-back: #292b29;
	}

	.works-device-front,
	.works-device-back {
		position: absolute;
		inset: 0;
		padding: 0.28rem;
		overflow: hidden;
		border: 1px solid
			color-mix(
				in srgb,
				var(--fallback-edge) calc(var(--device-render-opacity, 0) * 100%),
				var(--foreground)
			);
		border-radius: min(5svh, 2rem);
		opacity: max(var(--device-render-opacity, 0), var(--cover-outline-progress, 0));
		backface-visibility: hidden;
	}

	.works-device-front::before,
	.works-device-back::before {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: var(--fallback-frame);
		opacity: var(--device-render-opacity, 0);
	}

	.works-device-back {
		transform: rotateY(180deg);
	}

	.works-device-back::before {
		background: var(--fallback-back);
	}

	.works-device-front img {
		position: relative;
		opacity: var(--device-render-opacity, 0);
		display: block;
		inline-size: 100%;
		block-size: 100%;
		border-radius: inherit;
		object-fit: cover;
	}

	.works-case-button {
		display: inline-flex;
		align-items: center;
		gap: 0.5em;
		min-block-size: 44px;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--foreground);
		cursor: pointer;
		font-size: 0.875rem;
		font-weight: 600;
		text-decoration: underline;
		text-decoration-color: var(--border);
		text-underline-offset: 0.3em;
	}

	.works-case-button:hover {
		color: var(--accent);
		text-decoration-color: currentColor;
	}

	.works-progress {
		grid-column: 1 / -1;
		position: relative;
		inline-size: 100%;
		block-size: 1px;
		background: var(--border);
	}

	.works-progress::before,
	.works-progress::after {
		content: '';
		position: absolute;
		background: var(--accent);
	}

	.works-progress::before {
		inset: 0;
		transform: scaleX(var(--progress));
		transform-origin: left center;
	}

	.works-progress::after {
		inset-block-start: 50%;
		inset-inline-start: calc(var(--progress) * 100%);
		inline-size: 1px;
		block-size: 9px;
		translate: -50% -50%;
	}

	.works-list {
		display: none;
	}

	.works-case-dialog {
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

	.works-case-dialog::backdrop {
		background: rgb(0 0 0 / 55%);
	}

	@media (prefers-reduced-motion: reduce) {
		.works-track,
		.works-stage {
			min-block-size: 0;
		}

		.works-stage {
			position: static;
		}

		.works-entry-anchor,
		.works-cover,
		.works-cover-cue,
		.works-project-number,
		.works-progress,
		.works-showcase {
			display: none;
		}

		.works-list {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
			gap: 3rem 1.5rem;
		}

		.works-project-summary {
			display: grid;
			justify-items: center;
			gap: clamp(0.65rem, 2.5svh, 1.5rem);
		}

		.works-project-summary img {
			inline-size: min(100%, 13rem);
			block-size: auto;
			border-radius: 1rem;
		}
	}

	@media (max-width: 40rem) {
		.works-cover-waves {
			inset-inline-start: -55%;
			inline-size: 175%;
		}

		.works-project-meta {
			gap: 0.25rem;
		}
	}

	@media (min-width: 48rem) {
		.works-title-animated {
			font-size: clamp(2.5rem, 4vw, 4rem);
		}

		.works-device {
			block-size: min(53svh, 33rem);
		}
	}

	@media (orientation: landscape) and (max-height: 32rem) {
		.works-cover-type {
			font-size: 1.1rem;
		}

		.works-layout {
			row-gap: 1rem;
		}

		.works-showcase {
			row-gap: 0.75rem;
		}

		.works-project-info {
			row-gap: 0.5rem;
		}

		.works-title-animated {
			font-size: 2rem;
		}

		.works-device {
			block-size: 42svh;
		}
	}
</style>
