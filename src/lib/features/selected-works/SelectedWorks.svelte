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
		addCoverTypographyArrival,
		addCoverTypographyExit,
		addCoverWavesArrival,
		addCoverExit,
		addProjectPhoneDrawing,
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
	import BlueprintBlock from '#lib/components/blueprint/BlueprintBlock.svelte';

	let { model }: { model?: GLTF } = $props();

	// Layout
	let track: HTMLDivElement;
	let entryAnchor: HTMLDivElement;
	let layout: HTMLDivElement;

	// Cover
	let cover: HTMLDivElement;
	let coverBackground: HTMLDivElement;
	let coverWaves: SVGSVGElement;
	let coverType: HTMLDivElement;

	// Showcase
	let projectCurrent: HTMLSpanElement;
	let device: HTMLDivElement;
	let deviceCanvas: HTMLDivElement;
	let projectMeta: HTMLDivElement;
	let caseButton: HTMLButtonElement;

	// Case Study
	let caseDialog: HTMLDialogElement;

	// Constants
	const coverTitle = 'SELECTED WORKS.';
	const lastProjectIndex = projects.length - 1;
	const entryEndTolerance = 1;

	// Project State
	let activeIndex = $state(0);
	let workProgress = $state(0);
	let selectedProject = $state<(typeof projects)[number] | null>(null);
	let showBlueprintArt = $state(false);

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
		if (!caseDialog.open) caseDialog.showModal();
	}

	onMount(() => {
		gsap.registerPlugin(ScrollTrigger);
		const motion = gsap.matchMedia();

		motion.add('(prefers-reduced-motion: no-preference)', () => {
			let deviceRenderer: ReturnType<typeof createDeviceRenderer>;
			const screens: (HTMLImageElement | undefined)[] = [];
			let enteredAt = 0;
			let transition: gsap.core.Timeline | undefined;
			let releaseScroll: (() => void) | undefined;
			let ready = false;
			let disposed = false;
			let solidOpacity = 0;
			const outlineReveal = { progress: 0 };

			// Device rendering
			function drawDevice() {
				deviceRenderer?.render(
					screens[activeIndex],
					entryPose ?? phonePose,
					solidOpacity,
					outlineReveal.progress
				);
				device.style.setProperty('--device-render-opacity', String(solidOpacity));
				if (!deviceRenderer) {
					device.style.setProperty('--device-outline-reveal', String(outlineReveal.progress));
				}
			}

			function unlockScroll() {
				const release = releaseScroll;
				releaseScroll = undefined;
				release?.();
			}

			// Project transition helpers
			function addProjectDetailsArrival(timeline: gsap.core.Timeline, swapTime: number) {
				timeline
					.fromTo(
						projectMeta,
						{ '--meta-reveal': 0 },
						{ '--meta-reveal': 1, duration: 0.28, ease: 'none', immediateRender: false },
						swapTime + 0.2
					)
					.fromTo(
						caseButton,
						{ autoAlpha: 0, y: 7 },
						{ autoAlpha: 1, y: 0, duration: 0.18, ease: 'sine.out', immediateRender: false },
						swapTime + 0.42
					);
			}

			function getProjectDigits() {
				return projectCurrent.querySelectorAll<HTMLElement>('.works-project-digit > span');
			}

			function addProjectNumberTransition(timeline: gsap.core.Timeline, swapTime: number) {
				const digits = getProjectDigits();
				const digitDuration = 0.14;
				const digitStagger = 0.045;

				timeline
					.to(
						digits,
						{
							yPercent: -100,
							duration: digitDuration,
							stagger: digitStagger,
							ease: 'power2.in'
						},
						swapTime - digitDuration - digitStagger * (digits.length - 1)
					)
					.fromTo(
						digits,
						{ yPercent: 100 },
						{
							yPercent: 0,
							duration: digitDuration,
							stagger: digitStagger,
							ease: 'power2.out',
							immediateRender: false
						},
						swapTime
					);
			}

			function playTransition(nextIndex: number, scrollProgress: number) {
				const direction = Math.sign(nextIndex - activeIndex);
				const tiltDirection = Math.min(activeIndex, nextIndex) % 2 === 0 ? -1 : 1;
				const startPullback = phonePose.pullback;
				const endPullback = getProjectPullback(scrollProgress, scrollProgress, nextIndex);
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
						enteredAt = scrollProgress;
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
					.to(frame, { barProgress: scrollProgress, duration: 0.25, ease: 'sine.out' }, 0)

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
					.to(caseButton, { autoAlpha: 0, y: 7, duration: 0.14 }, swapTime - 0.19)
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
				addProjectDetailsArrival(transition, swapTime);
				addProjectNumberTransition(transition, swapTime);

				releaseScroll = lockScroll();
				transition.play();
			}

			function updateProject(scrollProgress: number, animate: boolean) {
				if (transition) return;

				const nextIndex = getProjectIndex(scrollProgress);

				if (
					nextIndex !== activeIndex &&
					ready &&
					animate &&
					scrollProgress > 0 &&
					scrollProgress < 1 &&
					!isScrollLocked()
				) {
					playTransition(nextIndex, scrollProgress);
					return;
				}

				if (!ready || nextIndex !== activeIndex) {
					enteredAt = scrollProgress;
				}

				activeIndex = nextIndex;
				workProgress = scrollProgress;

				phonePose = {
					...FRONT_PHONE_POSE,
					pullback: getProjectPullback(scrollProgress, enteredAt, activeIndex)
				};

				drawDevice();
			}

			// Cover typography and arrival
			const coverElements = {
				cover,
				coverBackground,
				coverWaves
			};
			const measureTypography = () => measureCoverTypography(coverType);
			measureTypography();
			const typographyResize = new ResizeObserver(measureTypography);
			typographyResize.observe(coverType);
			void document.fonts.ready.then(() => {
				if (!disposed) measureTypography();
			});

			const coverWavesArrival = gsap.timeline({ paused: true });
			const coverTypographyArrival = gsap.timeline({ paused: true });
			const coverTypographyExit = gsap.timeline({ paused: true });
			const entryTimeline = gsap.timeline({ paused: true });
			let reachedCover = false;
			let releaseCoverScroll: (() => void) | undefined;
			addCoverWavesArrival(coverWavesArrival, coverElements);
			addCoverTypographyArrival(coverTypographyArrival, coverType, 0.45);
			addCoverTypographyExit(coverTypographyExit, coverType);

			function unlockCoverScroll() {
				const release = releaseCoverScroll;
				releaseCoverScroll = undefined;
				release?.();
			}

			function unlockCoverWhenReady() {
				if (
					releaseCoverScroll &&
					coverWavesArrival.progress() === 1 &&
					coverTypographyArrival.progress() === 1
				) {
					alignHeldCover(entryTrigger);
					unlockCoverScroll();
				}
			}

			coverWavesArrival.eventCallback('onComplete', unlockCoverWhenReady);
			coverTypographyArrival.eventCallback('onComplete', unlockCoverWhenReady);

			function syncCoverArrival(inCoverRange: boolean) {
				// The scroll-linked exit owns the wave paths until it has rewound to the cover.
				if (entryTimeline.progress() > 0) return;

				if (inCoverRange || releaseCoverScroll) {
					coverWavesArrival.play();
					coverTypographyArrival.play();
				} else {
					reachedCover = false;
					coverWavesArrival.reverse();
					coverTypographyArrival.reverse();
				}
			}

			const coverTrigger = ScrollTrigger.create({
				trigger: track,
				start: 'top center',
				end: 'top top',
				onUpdate: (self) => {
					if (
						!releaseCoverScroll &&
						entryTimeline.progress() === 0 &&
						self.scroll() <= self.end - 1
					) {
						reachedCover = false;
					}
				},
				onEnter: () => syncCoverArrival(true),
				onLeaveBack: () => syncCoverArrival(false)
			});

			// Entry: cover exit, Blueprint drawing, device rotation and solid reveal
			const entryFrame = { turn: 0, solid: 0 };

			const drawingStart = 0.62;
			const drawingDuration = 2.1;

			const turnStart = drawingStart + drawingDuration;
			const turnDuration = 0.86;

			const solidDuration = 0.46;
			const solidStart = turnStart + turnDuration - solidDuration;

			const fillDuration = 0.18;
			const fillStart = solidStart - fillDuration;

			addCoverExit(entryTimeline, coverElements);

			entryTimeline
				.fromTo(
					layout,
					{ '--blueprint-draw': 0 },
					{
						'--blueprint-draw': 1,
						duration: drawingDuration,
						ease: 'none',
						immediateRender: true
					},
					drawingStart
				)
				.fromTo(
					device,
					{ autoAlpha: 0 },
					{
						autoAlpha: 1,
						duration: 0.28,
						ease: 'sine.out'
					},
					drawingStart
				);

			addProjectPhoneDrawing(entryTimeline, outlineReveal, drawingStart, drawingDuration);

			entryTimeline
				// Device Rotation
				.to(
					entryFrame,
					{
						turn: 1,
						duration: turnDuration,
						ease: 'sine.inOut'
					},
					turnStart
				)

				// Blueprint Fill
				.fromTo(
					layout,
					{ '--blueprint-fill': 0 },
					{
						'--blueprint-fill': 1,
						duration: fillDuration,
						ease: 'power2.inOut',
						immediateRender: true
					},
					fillStart
				)

				// Device Solid
				.to(
					entryFrame,
					{
						solid: 1,
						duration: solidDuration,
						ease: 'sine.inOut'
					},
					solidStart
				)

				// Blueprint Reveal

				.fromTo(
					layout,
					{ '--blueprint-reveal': 0 },
					{
						'--blueprint-reveal': 1,
						duration: solidDuration,
						ease: 'sine.inOut',
						immediateRender: true
					},
					solidStart
				);

			// Scroll synchronization and gesture boundaries
			let showingProjects = false;
			let consumeForwardGesture = false;
			const clampProgress = gsap.utils.clamp(0, 1);

			function syncEntry(scrollProgress: number) {
				const progress = releaseCoverScroll ? 0 : clampProgress(scrollProgress);

				if (ready && progress > 0 && !reachedCover) {
					if (!isScrollLocked()) stopOnCover();
					return;
				}

				if (progress === 1 && showingProjects) return;

				const returningToCover = showingProjects;
				showingProjects = progress === 1;
				const wasExiting = entryTimeline.progress() > 0;
				if (progress > 0 && !wasExiting) {
					coverWavesArrival.pause().progress(1, true);
					if (ready) coverTypographyExit.play();
					else coverTypographyExit.progress(1, true);
				}

				entryTimeline.progress(progress, true);
				if (progress === 0) {
					if (wasExiting) coverTypographyExit.reverse();
					if (!releaseCoverScroll && entryTrigger.scroll() <= entryTrigger.start - 1) {
						reachedCover = false;
					}
					syncCoverArrival(coverTrigger.scroll() >= coverTrigger.start);
				}

				const entryTime = entryTimeline.time();

				layout.style.setProperty(
					'--blueprint-content-visibility',
					entryTime >= solidStart ? 'visible' : 'hidden'
				);

				showBlueprintArt = entryTime >= drawingStart && !showingProjects;

				// Keep the model in the showcase's original slot throughout the reveal.
				solidOpacity = entryFrame.solid;
				entryPose = showingProjects
					? null
					: { ...FRONT_PHONE_POSE, angle: -Math.PI * (1 - entryFrame.turn) };

				if (showingProjects) {
					// The project trigger may not have updated yet when one scroll crosses both ranges.
					const { start, end } = projectTrigger;
					updateProject(clampProgress((projectTrigger.scroll() - start) / (end - start)), false);
				} else if (returningToCover) {
					transition?.kill();
					gsap.set(getProjectDigits(), { clearProps: 'transform' });
					transition = undefined;
					unlockScroll();
					titleCover = 0;
					titleUncovering = false;
					titleReversing = false;
					updateProject(0, false);
				} else {
					drawDevice();
				}
			}

			function stopOnCover() {
				reachedCover = true;
				consumeForwardGesture = true;
				coverInput.consumeGesture();
				releaseCoverScroll ??= lockScroll();
				alignHeldCover(entryTrigger);
				syncEntry(0);
				unlockCoverWhenReady();
			}

			function stopOnFirstProject() {
				consumeForwardGesture = true;
				coverInput.consumeGesture();
				scrollToImmediately(entryTrigger.end);
			}

			const entryMotion = { progress: 0 };
			const entryScrub = gsap.to(entryMotion, {
				progress: 1,
				paused: true,
				ease: 'none',
				onUpdate: () => {
					if (ready) syncEntry(entryMotion.progress);
				}
			});

			function syncEntryAtScrollPosition(trigger: ScrollTrigger) {
				if (releaseCoverScroll) {
					alignHeldCover(trigger);
					syncEntry(0);
					return;
				}

				// Treat the same pixel tolerance used by the forward scroll stop as completion.
				const progress = trigger.scroll() >= trigger.end - entryEndTolerance ? 1 : trigger.progress;
				entryScrub.progress(progress, true);
				syncEntry(progress);
			}

			function alignHeldCover(trigger: ScrollTrigger) {
				if (Math.abs(window.scrollY - trigger.start) > 0.5) scrollToImmediately(trigger.start);
				trigger.getTween()?.pause();
				entryScrub.progress(0, true);
			}

			const entryTrigger = ScrollTrigger.create({
				trigger: track,
				start: 'top top',
				endTrigger: entryAnchor,
				end: 'top top',
				animation: entryScrub,
				scrub: 1.35,
				onUpdate: (self) => {
					if (!ready) return;
					if (releaseCoverScroll) {
						alignHeldCover(self);
						return;
					}
					if (self.direction < 0 || isScrollLocked()) return;
					if (!reachedCover && self.progress > 0) {
						stopOnCover();
					} else if (
						!showingProjects &&
						self.progress === 1 &&
						self.scroll() > self.end + entryEndTolerance
					) {
						stopOnFirstProject();
					}
				},
				onScrubComplete: (self) => {
					if (ready) syncEntryAtScrollPosition(self);
				},
				onRefresh: (self) => {
					if (!ready) return;
					self.getTween()?.pause();
					syncEntryAtScrollPosition(self);
				}
			});

			const projectTrigger = ScrollTrigger.create({
				trigger: entryAnchor,
				start: 'top top',
				endTrigger: track,
				end: 'bottom bottom',
				onUpdate: (self) => {
					if (showingProjects && entryTrigger.progress === 1 && window.scrollY >= self.start) {
						updateProject(self.progress, true);
					}
				},
				onRefresh: (self) => {
					if (showingProjects) updateProject(self.progress, false);
				}
			});

			const coverInput = bindScrollInput({
				onNewGesture() {
					if (!releaseCoverScroll) consumeForwardGesture = false;
				},
				handleDirection(direction) {
					if (releaseCoverScroll) return true;
					if (direction < 0) {
						consumeForwardGesture = false;
						return false;
					}
					const y = entryTrigger.scroll();
					return (
						consumeForwardGesture ||
						(!showingProjects && Math.abs(y - entryTrigger.end) <= entryEndTolerance)
					);
				},
				getBoundary(delta) {
					if (!ready || consumeForwardGesture || delta <= 0 || isScrollLocked()) return;
					const { start, end } = entryTrigger;
					const y = entryTrigger.scroll();
					if (!reachedCover && y + delta >= start) {
						return { position: start, stop: stopOnCover };
					}
					if (reachedCover && !showingProjects && y < end && y + delta > end) {
						return { position: end, stop: stopOnFirstProject };
					}
				}
			});

			reachedCover = entryTrigger.scroll() >= entryTrigger.start;
			entryTrigger.getTween()?.pause();
			syncEntryAtScrollPosition(entryTrigger);
			ready = true;
			if (reachedCover && entryTrigger.progress === 0) stopOnCover();

			// Lazy device initialization and project screen loading
			const observer = new IntersectionObserver(
				([entry]) => {
					if (!entry?.isIntersecting) return;
					observer.disconnect();
					if (!model) return;
					try {
						deviceRenderer = createDeviceRenderer(deviceCanvas, model.scene);
					} catch (error) {
						console.warn('[Selected Work] 3D device unavailable', error);
					}
					if (!deviceRenderer) return;
					deviceReady = true;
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

			// Cleanup
			return () => {
				disposed = true;
				titleReversing = false;
				coverInput.destroy();
				observer.disconnect();
				typographyResize.disconnect();
				coverTrigger.kill();
				coverWavesArrival.kill();
				coverTypographyArrival.kill();
				coverTypographyExit.kill();
				entryTrigger.kill();
				projectTrigger.kill();
				entryTimeline.kill();
				layout.style.removeProperty('--blueprint-content-visibility');
				showBlueprintArt = false;
				transition?.kill();
				unlockScroll();
				unlockCoverScroll();
				deviceRenderer?.destroy();
				deviceReady = false;
				device.style.removeProperty('--device-render-opacity');
				device.style.removeProperty('--device-outline-reveal');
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
		<div class="works-entry-anchor" bind:this={entryAnchor} aria-hidden="true"></div>
		<div class="works-stage">
			<div class="works-cover" bind:this={cover} aria-hidden="true">
				<div class="works-cover-background" bind:this={coverBackground}></div>
				<svg
					class="works-cover-waves"
					bind:this={coverWaves}
					viewBox="0 0 1600 900"
					preserveAspectRatio="xMidYMid slice"
				>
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
					<g fill="none">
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
									stroke-opacity={Math.min(1, trail.opacity + 0.26)}
									opacity="0"
									stroke-dasharray="3.8 103.8"
									stroke-dashoffset="3.8"
								/>
							</g>
						{/each}
					</g>
				</svg>
			</div>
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
													<text data-cover-glyph={index} class="works-cover-mask-glyph">{char}</text
													>
												{/each}
											</g>
											<g fill="black" stroke="none">
												{#each Array.from(coverTitle) as char, index (index)}
													<text data-cover-glyph={index} class="works-cover-mask-glyph">{char}</text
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
			<div class="works-layout" bind:this={layout}>
				<div class="works-header">
					<BlueprintBlock variant="outline" showArt={showBlueprintArt}>
						<span id="selected-work-title" class="works-heading text-eyebrow">SELECTED WORKS.</span>
					</BlueprintBlock>

					<BlueprintBlock variant="outline" showArt={showBlueprintArt}>
						<span class="works-project-number text-eyebrow">
							<span class="works-project-current" bind:this={projectCurrent}>
								{#each String(activeIndex + 1)
									.padStart(2, '0')
									.split('') as digit, index (index)}
									<span class="works-project-digit">
										<span>{digit}</span>
									</span>
								{/each}
							</span>
							/
							{String(projects.length).padStart(2, '0')}
						</span>
					</BlueprintBlock>

					<BlueprintBlock variant="ruler" showArt={showBlueprintArt}>
						<div
							class="works-progress"
							style:--progress={workProgress}
							role="progressbar"
							aria-label="프로젝트 탐색 진행률"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={Math.round(workProgress * 100)}
						></div>
					</BlueprintBlock>
				</div>

				<div class="works-showcase">
					<div
						class="works-device"
						bind:this={device}
						style:--phone-angle="{displayedPose.angle}rad"
						style:--phone-lean="{-displayedPose.lean}rad"
						style:--phone-scale={1 / (1 + displayedPose.pullback)}
						style:--phone-pitch="{-displayedPose.pitch}rad"
						role="img"
						aria-label={entryPose ? '아이폰 목업' : `${activeProject.title} 모바일 화면`}
					>
						<div class="works-device-shadow" aria-hidden="true"></div>
						<div
							class="works-device-canvas"
							class:is-ready={deviceReady}
							bind:this={deviceCanvas}
						></div>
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
						<BlueprintBlock variant="bounds" showArt={showBlueprintArt}>
							<h2
								class="works-title works-title-animated"
								class:clip-from-right={titleUncovering !== titleReversing}
								style:--title-cover={titleCover}
							>
								{activeProject.title}
							</h2>
						</BlueprintBlock>

						<div class="works-project-meta" bind:this={projectMeta}>
							{#each featuredStack as tech, index (index)}
								<BlueprintBlock variant="placeholder" showArt={showBlueprintArt}>
									<span style:--tag-delay={index * metaTagDelay}>{tech}</span>
								</BlueprintBlock>
							{/each}

							<BlueprintBlock variant="placeholder" showArt={showBlueprintArt}>
								<span style:--tag-delay={featuredStack.length * metaTagDelay}
									>{activeProject.year}</span
								>
							</BlueprintBlock>
						</div>

						<BlueprintBlock variant="placeholder" showArt={showBlueprintArt}>
							<button
								class="works-case-button"
								bind:this={caseButton}
								type="button"
								onclick={() => openCaseStudy(activeProject)}
							>
								케이스 스터디 보기 <span aria-hidden="true">↗</span>
							</button>
						</BlueprintBlock>
					</div>
				</div>
			</div>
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
		bind:this={caseDialog}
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
	/* Section & Scroll Layout */

	.selected-works {
		margin-block-start: clamp(3rem, 9vw, 9rem);
	}

	.works-track {
		--works-entry-length: clamp(64rem, 240svh, 170rem);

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

	/* Cover — Background & Waves */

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
		block-size: 100%;
	}

	.works-cover-waves stop {
		stop-color: var(--accent);
	}

	.works-cover-wave-head {
		stroke: color-mix(in srgb, var(--accent) 58%, var(--foreground));
		stroke-linecap: round;
	}

	/* Cover — Typography & Reveal */

	.works-cover-layout {
		position: absolute;
		z-index: 3;
		inset: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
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

	/* Showcase — Layout & Header */

	.works-layout {
		position: relative;
		z-index: 2;
		display: grid;
		align-content: start;
		inline-size: min(100%, var(--works-content-width));
		row-gap: clamp(1.5rem, 5.5svh, 3.75rem);
	}

	.works-header {
		display: grid;
		grid-template-columns: minmax(0, 1fr) max-content;
		align-items: center;
		align-content: start;
		gap: 0.75rem 1rem;
		text-align: start;
	}

	.works-header > :global([data-blueprint='outline']:first-child) {
		justify-self: start;
		inline-size: max-content;
	}

	.works-header > :global([data-blueprint='outline']:nth-child(2)) {
		justify-self: end;
		inline-size: max-content;
	}

	.works-header > :global([data-blueprint='ruler']) {
		grid-column: 1 / -1;
		inline-size: 100%;
	}

	.works-heading {
		margin: 0;
	}

	.works-project-current {
		display: inline-flex;
		font-variant-numeric: tabular-nums;
		line-height: inherit;
	}

	.works-project-digit {
		display: block;
		overflow: hidden;
		inline-size: 1ch;
	}

	.works-project-digit > span {
		display: block;
		text-align: center;
	}

	.works-showcase {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-areas: 'device' 'info';
		place-items: center;
		row-gap: clamp(1rem, 3.2svh, 1.75rem);
	}

	.works-progress {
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

	/* Device — Stage & Shadow */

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

	/* Device — Canvas */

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

	/* Device — CSS Fallback */

	.works-device-fallback {
		--fallback-frame: linear-gradient(145deg, #fcfdff, #b9bfc8 42%, #f2f4f7 69%, #a5adb7);
		--fallback-edge: #a9b0ba;
		--fallback-back: #f4f5f8;
		position: relative;
		block-size: 80%;
		aspect-ratio: 0.475;
		border-radius: min(5svh, 2rem);
		transform: scale(var(--phone-scale)) rotateZ(var(--phone-lean)) rotateX(var(--phone-pitch))
			rotateY(var(--phone-angle));
		transform-style: preserve-3d;
	}

	.works-device-fallback::after {
		content: '';
		position: absolute;
		inset: 0;
		border: 1px solid var(--foreground);
		border-radius: min(5svh, 2rem);
		opacity: calc(var(--device-outline-reveal, 0) * (1 - var(--device-render-opacity, 0)));
		pointer-events: none;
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
		opacity: var(--device-render-opacity, 0);
		backface-visibility: hidden;
	}

	.works-device-front::before,
	.works-device-back::before {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: var(--fallback-frame);
	}

	.works-device-back {
		transform: rotateY(180deg);
	}

	.works-device-back::before {
		background: var(--fallback-back);
	}

	.works-device-front img {
		position: relative;
		display: block;
		inline-size: 100%;
		block-size: 100%;
		border-radius: inherit;
		object-fit: cover;
	}

	/* Project — Details & Title Reveal */

	.works-project-info {
		grid-area: info;
		display: grid;
		justify-items: center;
		align-content: start;
		inline-size: 100%;
		row-gap: clamp(0.75rem, 1.8svh, 1rem);
		text-align: center;
	}

	.works-project-info > :global([data-blueprint]) {
		max-inline-size: 100%;
	}

	.works-title {
		margin: 0;
		font-weight: 700;
	}

	.works-title-animated {
		position: relative;
		padding-inline: 0.1em;
		clip-path: inset(0 0 0 calc(var(--title-cover) * 100%));
	}

	.works-title-animated.clip-from-right {
		clip-path: inset(0 calc(var(--title-cover) * 100%) 0 0);
	}

	.works-project-meta {
		display: flex;
		justify-content: center;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.375rem;
	}

	.works-project-meta span {
		--tag-reveal: clamp(0, calc((var(--meta-reveal, 1) - var(--tag-delay)) * 2), 1);

		display: inline-block;
		padding: 0.2rem 0.375rem;
		background: color-mix(in srgb, var(--foreground) 5%, var(--background));
		border-radius: 2px;
		color: var(--muted);
		font-size: var(--font-size-caption);
		line-height: 1.4;
		opacity: var(--tag-reveal);
		translate: 0 calc((1 - var(--tag-reveal)) * 0.375rem);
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

	/* Project — List & Dialog */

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

	/* Motion Preferences */

	@media (prefers-reduced-motion: no-preference) {
		.works-device {
			visibility: hidden;
			opacity: 0;
		}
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
		.works-cover-layout,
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

		.works-header > :global([data-blueprint='outline']:nth-child(2)),
		.works-header > :global([data-blueprint='ruler']) {
			display: none;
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

	/* Responsive Layout */

	@media (max-width: 40rem) {
		.works-project-meta {
			gap: 0.25rem;
		}
	}

	@media (min-width: 48rem) {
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

		.works-device {
			block-size: 42svh;
		}
	}
</style>
