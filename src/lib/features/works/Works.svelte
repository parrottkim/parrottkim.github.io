<script lang="ts">
	import { copy, getLocale } from '#lib/locale.ts';
	import './works.css';
	import { onMount } from 'svelte';
	import { MathUtils } from 'three';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
	import {
		triggerAtContentTop,
		bindScrollInput,
		isScrollLocked,
		lockScroll,
		scrollToImmediately
	} from '#lib/scroll/scroll.ts';
	import { createDeviceRenderer } from './device-renderer';
	import WorksCover from './WorksCover.svelte';
	import {
		addCoverTypographyArrival,
		addCoverTypographyExit,
		addCoverWavesArrival,
		addCoverExit,
		addProjectPhoneDrawing,
		measureCoverTypography
	} from './works-cover';
	import {
		FRONT_PHONE_POSE,
		createWorksProgress,
		getFeaturedStack,
		getProjectIndex,
		getProjectStop,
		getProjectPullback,
		worksTiming,
		type PhonePose
	} from './works-motion';
	import BlueprintBlock from '#lib/components/blueprint/BlueprintBlock.svelte';
	import {
		createBlueprintSurface,
		type BlueprintFrame,
		type TransitionBlock,
		type TransitionSurface
	} from '#lib/navigation/blueprint-transition.ts';
	import { getProjectCopy, projects, projectTotal } from '#lib/data/projects.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';

	let {
		model,
		transitioning = false,
		pageBlock
	}: { model?: GLTF; transitioning?: boolean; pageBlock: TransitionBlock } = $props();

	// Layout
	let track: HTMLDivElement;
	let stage: HTMLDivElement;
	let coverAnchor: HTMLDivElement;
	let entryAnchor: HTMLDivElement;
	let layout: HTMLDivElement;
	let pageSurface: TransitionSurface | undefined;

	export function getTransitionSurface() {
		return pageSurface;
	}

	let worksCover: ReturnType<typeof WorksCover>;

	// Showcase
	let projectCurrent: HTMLSpanElement;
	let device: HTMLDivElement;
	let deviceCanvas: HTMLDivElement;
	let projectMeta: HTMLDivElement;
	let caseButton = $state<HTMLAnchorElement>();
	let openingCaseStudy = false;

	// Constants
	const lastProjectIndex = projects.length - 1;
	const entryEndTolerance = 1;

	// Project State
	let activeIndex = $state(0);
	let workProgress = $state(0);
	let showBlueprintArt = $state(false);
	let showingProjects = $state(true);
	let pageTransition = $state.raw<BlueprintFrame | null>(null);

	// Device State
	let deviceReady = $state(false);
	let phonePose = $state.raw(FRONT_PHONE_POSE);
	let entryPose = $state.raw<PhonePose | null>(null);

	// Title Animation State
	let titleCover = $state(0);
	let titleUncovering = $state(false);
	let titleReversing = $state(false);

	// Derived State
	const isMobile = new MediaQuery('(max-width: 48rem)');

	let blueprintArt = $derived(showBlueprintArt || pageTransition !== null);
	let activeProject = $derived(projects[activeIndex]);
	let featuredStack = $derived(
		getFeaturedStack(activeProject.stack, isMobile.current ? 3 : Infinity)
	);
	let metaTagDelay = $derived(0.5 / Math.max(1, featuredStack.length));
	let displayedPose = $derived(entryPose ?? phonePose);

	async function openCaseStudy(
		event: MouseEvent & { currentTarget: HTMLAnchorElement },
		slug: string
	) {
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return;

		event.preventDefault();

		if (
			!showingProjects ||
			isScrollLocked() ||
			transitioning ||
			openingCaseStudy ||
			page.state.caseStudy
		)
			return;

		const url = resolve(`works/${slug}/`);
		event.currentTarget.focus({ preventScroll: true });
		openingCaseStudy = true;
		try {
			await goto(url, { shallow: true, state: { caseStudy: slug } });
		} catch (error) {
			console.error('[Case Study Navigation]', error);
			window.location.assign(url);
		} finally {
			openingCaseStudy = false;
		}
	}

	onMount(() => {
		if (!caseButton) return;
		const projectCaseButton = caseButton;
		gsap.registerPlugin(ScrollTrigger);
		const motion = gsap.matchMedia();

		motion.add('(prefers-reduced-motion: no-preference)', () => {
			const { cover, coverBackground, coverWaves, coverType } = worksCover.getElements();
			showingProjects = false;
			let deviceRenderer: ReturnType<typeof createDeviceRenderer>;
			const screens: (HTMLImageElement | undefined)[] = [];
			let enteredAt = 0;
			let transition: gsap.core.Timeline | undefined;
			let releaseScroll: (() => void) | undefined;
			let ready = false;
			let disposed = false;
			let solidOpacity = 0;

			const outlineReveal = { progress: 0 };

			const progressMotion = createWorksProgress(workProgress, (value) => (workProgress = value));

			// Device rendering
			function drawDevice() {
				const opacity = pageTransition?.reveal ?? solidOpacity;

				const outline = pageTransition ? 1 : outlineReveal.progress;

				deviceRenderer?.render(screens[activeIndex], entryPose ?? phonePose, opacity, outline);

				device.style.setProperty('--device-render-opacity', String(opacity));

				if (!deviceRenderer) {
					device.style.setProperty('--device-outline-reveal', String(outline));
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
						projectCaseButton,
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
				const { digit: digitDuration, digitStagger } = worksTiming.projectChange;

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

			function playTransition(nextIndex: number) {
				const stopProgress = getProjectStop(nextIndex);
				progressMotion.set(stopProgress, 'instant');

				const direction = Math.sign(nextIndex - activeIndex);
				const tiltDirection = Math.min(activeIndex, nextIndex) % 2 === 0 ? -1 : 1;
				const startPullback = phonePose.pullback;
				const endPullback = 0;
				const endPose = FRONT_PHONE_POSE;
				const frame = { progress: 0, cover: 0 };

				const { duration, titleWipe, turns, leanDegrees, pitchDegrees } = worksTiming.projectChange;
				const swapTime = duration / 2;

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
										lean: tiltDirection * MathUtils.degToRad(leanDegrees) * arc,
										pitch: MathUtils.degToRad(pitchDegrees) * arc,
										pullback: MathUtils.lerp(startPullback, endPullback, frame.progress)
									};

						titleCover = frame.cover;

						drawDevice();
					},
					onComplete: () => {
						enteredAt = stopProgress;
						titleCover = 0;

						unlockScroll();
						transition = undefined;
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
							duration: titleWipe,
							ease: 'power2.inOut'
						},
						swapTime - titleWipe
					)
					.to(projectCaseButton, { autoAlpha: 0, y: 7, duration: 0.14 }, swapTime - 0.19)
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
							duration: titleWipe,
							ease: 'power2.inOut'
						},
						swapTime
					);
				addProjectDetailsArrival(transition, swapTime);
				addProjectNumberTransition(transition, swapTime);

				// Stop at the destination before locking and playing the transition.
				const { start, end } = projectTrigger;
				scrollToImmediately(start + (end - start) * stopProgress);
				releaseScroll = lockScroll();
				transition.play();
			}

			function updateProject(scrollProgress: number, animate: boolean) {
				if (transition || pageTransition !== null) return;
				if (animate && ready && isScrollLocked()) return;

				let progress = gsap.utils.clamp(0, 1, scrollProgress);
				const tolerance = 1 / Math.max(1, projectTrigger.end - projectTrigger.start);
				const nextIndex = getProjectIndex(progress, ready ? activeIndex : undefined, tolerance);

				if (nextIndex !== activeIndex && ready && animate) {
					// A fast gesture still stops at the next adjacent project.
					playTransition(activeIndex + Math.sign(nextIndex - activeIndex));
					return;
				}

				const stopProgress = getProjectStop(nextIndex);
				if (Math.abs(progress - stopProgress) <= tolerance) progress = stopProgress;

				if (!ready || nextIndex !== activeIndex) {
					enteredAt = progress;
				}

				activeIndex = nextIndex;
				progressMotion.set(progress, animate ? 'follow' : 'instant');

				phonePose = {
					...FRONT_PHONE_POSE,
					pullback: getProjectPullback(progress, enteredAt, activeIndex)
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
			addCoverTypographyArrival(coverTypographyArrival, coverType, worksTiming.coverTitleDelay);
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

			const handoff = track.closest<HTMLElement>('[data-section-handoff]');
			coverWavesArrival.eventCallback('onComplete', unlockCoverWhenReady);
			coverTypographyArrival.eventCallback('onComplete', unlockCoverWhenReady);

			function syncCoverArrival() {
				// The scroll-linked exit owns the wave paths until it has rewound to the cover.
				if (entryTimeline.progress() > 0) return;

				if (handoff) {
					const progress = releaseCoverScroll ? 1 : Number(handoff.dataset.coverProgress ?? 0);
					coverWavesArrival.progress(progress, true);
					coverTypographyArrival.progress(progress, true);
					if (progress < 1) reachedCover = false;
				} else if (standaloneCoverVisible || releaseCoverScroll) {
					coverWavesArrival.play();
					coverTypographyArrival.play();
				} else {
					reachedCover = false;
					coverWavesArrival.reverse();
					coverTypographyArrival.reverse();
				}
			}

			let standaloneCoverVisible = false;
			function syncStandaloneCover(trigger: ScrollTrigger) {
				standaloneCoverVisible = trigger.scroll() >= trigger.start;
				syncCoverArrival();
			}

			const coverTrigger = handoff
				? undefined
				: ScrollTrigger.create({
						trigger: track,
						start: 'top center',
						endTrigger: coverAnchor,
						end: triggerAtContentTop,
						onEnter: syncStandaloneCover,
						onLeaveBack: syncStandaloneCover,
						onRefresh: syncStandaloneCover
					});
			handoff?.addEventListener('handoff-progress', syncCoverArrival);

			// Entry: cover exit, Blueprint drawing, device rotation and solid reveal
			const entryFrame = { turn: 0, solid: 0 };

			addCoverExit(entryTimeline, coverElements);

			const drawingStart = entryTimeline.duration();
			const {
				drawing: drawingDuration,
				turn: turnDuration,
				solid: solidDuration,
				fill: fillDuration
			} = worksTiming.entry;
			const turnStart = drawingStart + drawingDuration;
			const solidStart = turnStart + turnDuration - solidDuration;
			const fillStart = solidStart - fillDuration;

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
				.set(device, { visibility: 'visible' }, drawingStart);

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
			let consumeForwardGesture = false;
			const clampProgress = gsap.utils.clamp(0, 1);

			function syncEntry(scrollProgress: number) {
				if (pageTransition !== null) return;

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
					if (wasExiting) {
						if (handoff) coverTypographyExit.pause().progress(0);
						else coverTypographyExit.reverse();
					}
					if (!releaseCoverScroll && entryTrigger.scroll() <= entryTrigger.start - 1) {
						reachedCover = false;
					}
					syncCoverArrival();
				}

				const entryTime = entryTimeline.time();

				if (entryTime >= drawingStart && coverTypographyExit.progress() < 1) {
					coverTypographyExit.pause().progress(1, true);
				}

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
					gsap.set(projectCaseButton, { clearProps: 'opacity,transform,visibility' });
					projectMeta.style.removeProperty('--meta-reveal');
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
				trigger: coverAnchor,
				start: triggerAtContentTop,
				endTrigger: entryAnchor,
				end: triggerAtContentTop,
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
				onLeaveBack: (self) => {
					if (!ready || !handoff) return;
					self.getTween()?.pause();
					syncEntryAtScrollPosition(self);
				},
				onRefresh: (self) => {
					if (!ready) return;
					self.getTween()?.pause();
					syncEntryAtScrollPosition(self);
				}
			});

			const projectTrigger = ScrollTrigger.create({
				trigger: entryAnchor,
				start: triggerAtContentTop,

				end: () =>
					`+=${Math.max(1, track.clientHeight - entryAnchor.offsetTop - stage.clientHeight)}`,

				onUpdate: (self) => {
					if (!showingProjects) return;

					updateProject(self.progress, entryTrigger.progress === 1);
				},

				onRefresh: (self) => {
					if (showingProjects) {
						updateProject(self.progress, false);
					}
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

			// Page transition (owned by the root route).
			pageSurface = createBlueprintSurface({
				target: layout,
				block: pageBlock,
				available: () => ready && showingProjects && !transition && !disposed,
				setFrame: (frame) => {
					pageTransition = frame;
					drawDevice();
				}
			});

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
				pageSurface?.dispose();
				pageSurface = undefined;
				showingProjects = true;
				titleReversing = false;
				coverInput.destroy();
				observer.disconnect();
				typographyResize.disconnect();
				coverTrigger?.kill();
				handoff?.removeEventListener('handoff-progress', syncCoverArrival);
				coverWavesArrival.kill();
				coverTypographyArrival.kill();
				coverTypographyExit.kill();
				entryTrigger.kill();
				projectTrigger.kill();
				entryTimeline.kill();
				progressMotion.destroy();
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
	const locale = getLocale();
	const text = $derived(copy[$locale]);
	const projectTitle = (project: (typeof projects)[number]) =>
		getProjectCopy(project, $locale).title;
</script>

<section id="works" class="works portfolio-section" aria-labelledby="works-title">
	<div class="works-track" bind:this={track} style:--work-transitions={lastProjectIndex}>
		<div
			class="works-cover-anchor"
			data-handoff-end
			aria-hidden="true"
			bind:this={coverAnchor}
		></div>
		<div class="works-entry-anchor" bind:this={entryAnchor} aria-hidden="true"></div>
		<div class="works-stage" bind:this={stage}>
			<WorksCover bind:this={worksCover} />

			<div class="works-layout" bind:this={layout}>
				<div class="works-header section-header page-container text-eyebrow">
					<BlueprintBlock variant="outline" showArt={blueprintArt}>
						<span id="works-title" class="works-heading">SELECTED WORKS.</span>
					</BlueprintBlock>

					<BlueprintBlock variant="outline" showArt={blueprintArt}>
						<span class="works-project-number">
							<span class="works-project-current" bind:this={projectCurrent}>
								{#each activeProject.number as digit, index (index)}
									<span class="works-project-digit">
										<span>{digit}</span>
									</span>
								{/each}
							</span>
							/
							{projectTotal}
						</span>
					</BlueprintBlock>
				</div>

				<BlueprintBlock variant="ruler" showArt={blueprintArt}>
					<div
						class="works-progress"
						style:--progress={workProgress}
						role="progressbar"
						aria-label={text.projectProgress}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={Math.round(workProgress * 100)}
					>
						<span class="works-progress-fill" aria-hidden="true"></span>
						<span class="works-progress-marker" aria-hidden="true"></span>
					</div>
				</BlueprintBlock>

				<div class="works-showcase page-container">
					<div class="works-project-info">
						<BlueprintBlock variant="bounds" showArt={blueprintArt}>
							<h2
								class="works-title works-title-animated"
								class:clip-from-right={titleUncovering !== titleReversing}
								style:--title-cover={titleCover}
							>
								{projectTitle(activeProject)}
							</h2>
						</BlueprintBlock>

						<div class="works-project-meta" bind:this={projectMeta}>
							{#each featuredStack as stack, index (index)}
								<BlueprintBlock variant="placeholder" showArt={blueprintArt}>
									<span
										class="works-meta-tag"
										class:has-color={!!stack.color}
										style:--tag-delay={index * metaTagDelay}
										style:--tech-color={stack.color}
									>
										{#if stack.icon}
											<img src={stack.icon} alt="" />{/if}
										{stack.name}</span
									>
								</BlueprintBlock>
							{/each}

							<BlueprintBlock variant="placeholder" showArt={blueprintArt}>
								<span class="works-meta-tag" style:--tag-delay={featuredStack.length * metaTagDelay}
									>{activeProject.year}</span
								>
							</BlueprintBlock>
						</div>

						<BlueprintBlock variant="outline" showArt={blueprintArt}>
							<a
								class="works-case-button text-button"
								bind:this={caseButton}
								aria-disabled={!showingProjects || transitioning}
								tabindex={!showingProjects || transitioning ? -1 : undefined}
								href={resolve(`works/${activeProject.slug}/`)}
								onclick={(event) => openCaseStudy(event, activeProject.slug)}
								data-sveltekit-preload-data="hover"
							>
								{text.viewCaseStudy} <span aria-hidden="true">↗</span>
							</a>
						</BlueprintBlock>
					</div>

					<div
						class="works-device"
						bind:this={device}
						style:--phone-angle="{displayedPose.angle}rad"
						style:--phone-lean="{-displayedPose.lean}rad"
						style:--phone-scale={1 / (1 + displayedPose.pullback)}
						style:--phone-pitch="{-displayedPose.pitch}rad"
						role="img"
						aria-label={entryPose
							? text.deviceMockup
							: text.projectScreen(projectTitle(activeProject))}
					>
						<div class="works-device-glow" aria-hidden="true"></div>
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
								<div class="works-device-outline" aria-hidden="true"></div>
							</div>
						{/if}
					</div>
				</div>

				<BlueprintBlock variant="ruler" showArt={blueprintArt}>
					<div class="works-footer-rule" aria-hidden="true"></div>
				</BlueprintBlock>

				<footer class="works-footer page-container text-eyebrow">
					<BlueprintBlock variant="outline" showArt={blueprintArt}>
						<span class="works-footer-index">
							{projectTitle(activeProject)}
						</span>
					</BlueprintBlock>

					<BlueprintBlock variant="outline" showArt={blueprintArt}>
						<div
							class="works-footer-indicator"
							style:--active-index={activeIndex}
							aria-hidden="true"
						>
							{#each projects as project (project.slug)}
								<span class="works-footer-segment"></span>
							{/each}

							<span class="works-footer-marker"></span>
						</div>
					</BlueprintBlock>

					<BlueprintBlock variant="outline" showArt={blueprintArt}>
						<span class="works-footer-hint">SCROLL TO EXPLORE ↓</span>
					</BlueprintBlock>
				</footer>
			</div>
		</div>

		<div class="works-list page-container">
			{#each projects as project (project.screen)}
				<article class="works-project-summary">
					<h3 class="works-title">{projectTitle(project)}</h3>
					<img
						src={project.screen}
						alt={text.projectScreen(projectTitle(project))}
						loading="lazy"
						width="780"
						height="1688"
					/>
					<a
						class="works-case-button text-button"
						href={resolve(`works/${project.slug}/`)}
						onclick={(event) => openCaseStudy(event, project.slug)}
						data-sveltekit-preload-data="hover"
					>
						{text.viewCaseStudy} <span aria-hidden="true">↗</span>
					</a>
				</article>
			{/each}
		</div>
	</div>
</section>
