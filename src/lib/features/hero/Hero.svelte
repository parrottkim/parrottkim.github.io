<script lang="ts">
	import { copy, getLocale } from '#lib/locale.ts';
	import { onMount } from 'svelte';
	import { MathUtils, type DataTexture } from 'three';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';
	import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
	import {
		triggerAtContentTop,
		bindScrollInput,
		isScrollLocked,
		lockScroll,
		scrollToImmediately
	} from '#lib/scroll/scroll.ts';
	import { createHeroScene } from './scene';
	import { getTunnelBurst, tunnelBurst, type TunnelTransition } from './tunnel';

	const heroMotion = {
		opening: { initialScale: 3.5, duration: 2.2, fadeDuration: 0.9 },
		handoff: {
			zoomDuration: 0.9,
			videoDelay: 0.06,
			backgroundFadeDuration: 0.4,
			titleDuration: 0.66,
			burstAtTitleProgress: 1 / 3,
			exitDuration: 0.86,
			approachResumeDuration: 0.1,
			reverseSpeed: 1.35
		}
	};

	let {
		model,
		environment,
		onReady,
		playIntro
	}: { model: GLTF; environment: DataTexture | null; onReady: () => void; playIntro: boolean } =
		$props();

	let section: HTMLElement;
	let heroCanvas: HTMLDivElement;
	let glow: HTMLDivElement;

	onMount(() => {
		gsap.registerPlugin(ScrollTrigger);

		const page = section.closest('main') ?? section;
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		type Phase = 'opening' | 'ready' | 'entering' | 'content' | 'leaving';
		type HeroHmrState = {
			introFinished: boolean;
			phase: Phase;
		};

		const hmrData = import.meta.hot?.data as { heroState?: HeroHmrState } | undefined;

		const savedState = hmrData?.heroState;

		// HMR로 재마운트되거나 이미 스크롤된 페이지라면 인트로 생략
		const skipIntro = reducedMotion || savedState?.introFinished === true || window.scrollY > 1;

		let disposed = false;
		let isVisible = true;
		let introFinished = skipIntro;

		function showSceneFallback(error: unknown) {
			console.warn('[Hero] 3D 초기화 실패', error);
			section.classList.add('intro-complete');
			page.style.setProperty('--content-reveal', '1');
			page.style.setProperty('--content-pointer-events', 'auto');
		}

		let heroScene: ReturnType<typeof createHeroScene>;
		try {
			heroScene = createHeroScene({ model, canvas: heroCanvas, environment });
		} catch (error) {
			showSceneFallback(error);
			onReady();
			return () => {
				page.style.removeProperty('--content-reveal');
				page.style.removeProperty('--content-pointer-events');
			};
		}

		const { pivot, setLidProgress, setScreenActive, updateTransition } = heroScene;
		let releaseIntroScroll = skipIntro ? undefined : lockScroll();

		let phase: Phase = 'opening';

		const openingState = {
			progress: 0
		};

		const transitionState: TunnelTransition = {
			zoom: 0,
			tunnelProgress: 0,
			exitProgress: 0,
			backgroundOpacity: 1,
			approachRate: 1
		};

		// Overlap the glyph handoff with the original burst.
		const handoffState = { videoReady: 0, progress: 0 };

		let openingTrigger: ScrollTrigger | null = null;
		let scrollContext: ReturnType<typeof gsap.context> | undefined;
		let releaseBoundaryScroll: (() => void) | undefined;
		let waitingForContentGesture = false;
		let boundaryRefreshFrame = 0;

		function renderTransition() {
			const motion = phase === 'entering' || phase === 'leaving' ? phase : 'normal';
			updateTransition(transitionState, motion);

			const decorationOpacity = 1 - MathUtils.smoothstep(transitionState.zoom, 0.08, 0.7);
			const { exitProgress } = transitionState;
			const handoff = handoffState.progress;
			const burst = getTunnelBurst(exitProgress);
			const contentReveal = handoffState.videoReady;

			// Crossfade the full-size blurred frame into the masked title and contours.
			const titleReveal = MathUtils.smoothstep(handoff, 0.08, 0.92);
			const fullscreenReveal = contentReveal * (1 - titleReveal);

			// Keep the original glyph zoom synchronized with the star burst.
			const titleScale = MathUtils.lerp(0.9, 1, burst);

			section.style.setProperty('--hero-decoration-opacity', String(decorationOpacity));
			heroCanvas.style.visibility = phase === 'content' ? 'hidden' : '';
			// The overlapping Hero must not intercept input after the handoff.
			section.style.pointerEvents = phase === 'content' ? 'none' : '';

			page.style.setProperty('--content-reveal', String(contentReveal));
			page.style.setProperty('--intro-fullscreen-reveal', String(fullscreenReveal));
			page.style.setProperty('--intro-title-reveal', String(titleReveal));
			page.style.setProperty('--intro-title-scale', String(titleScale));

			page.style.setProperty('--content-pointer-events', phase === 'content' ? 'auto' : 'none');
		}

		const {
			zoomDuration,
			videoDelay: handoffDelay,
			backgroundFadeDuration,
			titleDuration: titleHandoffDuration,
			burstAtTitleProgress,
			exitDuration,
			approachResumeDuration
		} = heroMotion.handoff;
		const backgroundFadeStart = zoomDuration + handoffDelay;
		const titleHandoffStart = backgroundFadeStart + backgroundFadeDuration;
		const burstStart = titleHandoffStart + titleHandoffDuration * burstAtTitleProgress;
		const exitStart = burstStart - exitDuration * tunnelBurst.start;
		const transition = gsap.timeline({
			paused: true,

			onUpdate: () => {
				renderTransition();
				saveHmrState();
			},

			onComplete: () => {
				phase = 'content';
				heroInput.consumeGesture();
				waitingForContentGesture = Boolean(releaseBoundaryScroll);
				renderTransition();
				saveHmrState();
			},

			onReverseComplete: () => {
				readyAtBoundary();
				renderTransition();
				saveHmrState();
			}
		});

		transition
			.to(
				transitionState,
				{
					zoom: 1,
					duration: zoomDuration,
					ease: 'power2.inOut'
				},
				0
			)
			.to(
				transitionState,
				{
					tunnelProgress: 1,
					duration: zoomDuration,
					ease: 'none'
				},
				0
			)
			.to(handoffState, { videoReady: 1, duration: handoffDelay, ease: 'none' }, zoomDuration)
			.to(
				transitionState,
				{ approachRate: 0.6, duration: handoffDelay, ease: 'sine.inOut' },
				zoomDuration
			)
			.to(
				transitionState,
				{
					backgroundOpacity: 0,
					duration: backgroundFadeDuration,
					ease: 'sine.inOut',
					onStart: () => {
						if (phase === 'entering') {
							section.dispatchEvent(new Event('hero-reveal-start', { bubbles: true }));
						}
					}
				},
				backgroundFadeStart
			)
			.to(
				handoffState,
				{ progress: 1, duration: titleHandoffDuration, ease: 'none' },
				titleHandoffStart
			)
			.to(
				transitionState,
				{ approachRate: 1, duration: approachResumeDuration, ease: 'sine.inOut' },
				exitStart - approachResumeDuration
			)
			.to(transitionState, { exitProgress: 1, duration: exitDuration, ease: 'none' }, exitStart);

		function saveHmrState() {
			if (!hmrData) return;

			hmrData.heroState = {
				introFinished,
				phase
			};
		}

		function scrollBoundary() {
			return openingTrigger?.end ?? 0;
		}

		function holdBoundary() {
			const boundary = scrollBoundary();
			if (!boundary) return;

			releaseBoundaryScroll ??= lockScroll();

			if (Math.abs(window.scrollY - boundary) > 0.5) {
				scrollToImmediately(boundary);
			}
		}

		function releaseBoundary() {
			const release = releaseBoundaryScroll;
			releaseBoundaryScroll = undefined;
			release?.();
		}

		function enterContent() {
			if (!introFinished || !openingTrigger) return;
			if (phase === 'entering' || phase === 'content') return;

			phase = 'entering';
			holdBoundary();

			setLidProgress(1);
			renderTransition();
			transition.timeScale(1).play();
		}

		function returnToHero() {
			if (!openingTrigger) return;
			if (phase === 'leaving' || phase === 'opening' || phase === 'ready') return;

			phase = 'leaving';
			holdBoundary();

			section.dispatchEvent(new Event('hero-reveal-leave', { bubbles: true }));
			renderTransition();
			transition.timeScale(heroMotion.handoff.reverseSpeed).reverse();
		}

		function handleDirection(direction: 1 | -1, isNewGesture: boolean) {
			if (!introFinished || reducedMotion || !openingTrigger) return false;
			if (waitingForContentGesture) return true;
			if (phase === 'entering' || phase === 'leaving') return true;

			if (phase === 'ready') {
				if (!isNewGesture) return true;
				if (direction > 0) {
					enterContent();
					return true;
				}
				phase = 'opening';
				releaseBoundary();
				return false;
			}

			if (phase !== 'content' || (!releaseBoundaryScroll && isScrollLocked())) return false;
			if (!releaseBoundaryScroll && Math.abs(window.scrollY - scrollBoundary()) > 3) return false;

			if (direction < 0) {
				if (!releaseBoundaryScroll) {
					holdForReturn();
				} else if (isNewGesture) {
					returnToHero();
				}
				return true;
			}

			if (releaseBoundaryScroll && !isNewGesture) return true;
			releaseBoundary();
			return false;
		}

		function holdForReturn() {
			heroInput.consumeGesture();
			holdBoundary();
		}

		const heroInput = bindScrollInput({
			onNewGesture() {
				if (!waitingForContentGesture) return;
				waitingForContentGesture = false;
				releaseBoundary();
			},
			handleDirection,
			getBoundary(delta) {
				if (!introFinished || reducedMotion || !openingTrigger) return;
				const y = window.scrollY;
				const end = openingTrigger.end;

				if (phase === 'opening' && delta > 0 && y < end && y + delta >= end) {
					return { position: end, stop: enterContent };
				}
				if (
					phase === 'content' &&
					!isScrollLocked() &&
					delta < 0 &&
					(Math.abs(y - end) <= 3 || (y > end && y + delta <= end))
				) {
					return { position: end, stop: holdForReturn };
				}
			}
		});

		function readyAtBoundary() {
			phase = 'ready';
			heroInput.consumeGesture();
			setLidProgress(1);
			holdBoundary();
		}

		function initializeScrollTrigger() {
			if (reducedMotion || disposed) return;

			let restoring = true;
			scrollContext = gsap.context(() => {
				gsap.to(openingState, {
					progress: 1,
					ease: 'none',

					scrollTrigger: {
						trigger: section,
						start: triggerAtContentTop,
						end: () => `+=${section.offsetHeight - heroCanvas.offsetHeight}`,
						scrub: true,

						onRefresh: (self) => {
							openingTrigger = self;
							if (!releaseBoundaryScroll) return;
							cancelAnimationFrame(boundaryRefreshFrame);
							boundaryRefreshFrame = requestAnimationFrame(() => {
								if (releaseBoundaryScroll) holdBoundary();
							});
						},

						onLeave: (self) => {
							openingTrigger = self;
							if (!restoring && phase === 'opening') enterContent();
						},

						onEnterBack: (self) => {
							openingTrigger = self;
							if (!restoring && phase === 'content' && !isScrollLocked()) holdForReturn();
						},

						invalidateOnRefresh: true
					},

					onUpdate: () => {
						if (phase === 'opening') {
							setLidProgress(MathUtils.smoothstep(openingState.progress, 0, 1));
						}
					}
				});
			}, section);

			ScrollTrigger.refresh();
			restoring = false;

			if (openingTrigger) {
				const start = openingTrigger.start;
				const end = openingTrigger.end;
				const y = window.scrollY;
				const isAtBoundary = Math.abs(y - end) <= 4;
				const wasEnteringContent =
					savedState?.phase === 'entering' || savedState?.phase === 'content';
				const restoreContent = y > end + 4 || (isAtBoundary && wasEnteringContent);

				if (restoreContent) {
					releaseBoundary();
					setLidProgress(1);
					phase = 'content';
					transition.pause().progress(1, true);
				} else if (y >= end - 4) {
					transition.pause().progress(0, true);
					readyAtBoundary();
				} else {
					releaseBoundary();
					const progress = MathUtils.clamp((y - start) / Math.max(1, end - start), 0, 1);

					openingState.progress = progress;
					setLidProgress(MathUtils.smoothstep(progress, 0, 1));
					phase = 'opening';
					transition.pause().progress(0, true);
				}

				renderTransition();
				saveHmrState();
			}
		}

		// Intro Animation
		const introState = {
			progress: 0
		};

		let introTimeline: gsap.core.Timeline | undefined;
		let introFrameRendered = false;
		let sceneFailed = false;

		if (skipIntro) {
			pivot.rotation.y = 0;
			pivot.scale.setScalar(1);
			setScreenActive(true);

			section.classList.add('intro-complete');

			if (reducedMotion) {
				setLidProgress(1);
			} else {
				initializeScrollTrigger();
			}
		} else {
			const { initialScale, duration, fadeDuration } = heroMotion.opening;
			pivot.scale.setScalar(initialScale);

			introTimeline = gsap
				.timeline({
					paused: true,
					onComplete: () => {
						pivot.rotation.y = 0;
						pivot.scale.setScalar(1);

						setLidProgress(0);
						setScreenActive(true);

						introFinished = true;
						section.classList.add('intro-complete');
						heroCanvas.style.removeProperty('opacity');
						glow.style.removeProperty('opacity');

						releaseIntroScroll?.();
						releaseIntroScroll = undefined;

						saveHmrState();
						initializeScrollTrigger();
					}
				})
				.to(
					introState,
					{
						progress: 1,
						duration,
						ease: 'power3.out',
						onUpdate: () => {
							const p = introState.progress;

							setLidProgress(1 - p);
							pivot.rotation.y = Math.PI * 2 * p;
							pivot.scale.setScalar(MathUtils.lerp(initialScale, 1, p));
						}
					},
					0
				)
				.fromTo(
					[heroCanvas, glow],
					{ opacity: 0 },
					{ opacity: 1, duration: fadeDuration, ease: 'power1.inOut' },
					0
				);
		}

		// Resize
		let hasCanvasSize = false;

		function resize() {
			if (sceneFailed) return;
			hasCanvasSize = heroScene.resize();
			if (!hasCanvasSize) return;

			if (introFinished && !reducedMotion) {
				renderTransition();
			}
		}

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(heroCanvas);

		// Visibility
		const visibilityObserver = new IntersectionObserver(
			([entry]) => {
				isVisible = entry.isIntersecting;
			},
			{ threshold: 0 }
		);

		visibilityObserver.observe(section);

		// Render Loop
		function tick(_time: number, deltaMs: number) {
			if (disposed || sceneFailed || !hasCanvasSize) return;

			if (!introFrameRendered) {
				introFrameRendered = true;
				try {
					heroScene.render();
				} catch (error) {
					sceneFailed = true;
					showSceneFallback(error);
					releaseIntroScroll?.();
					releaseIntroScroll = undefined;
				}
				onReady();
				return;
			}

			if (!isVisible || phase === 'content') return;

			// Keep the opening paused until the loader begins to fade.
			if (introTimeline && !introFinished && !playIntro) return;
			if (introTimeline && !introFinished) {
				const delta = Math.min(deltaMs / 1000, 1 / 30);
				introTimeline.time(introTimeline.time() + delta);
			}

			heroScene.render();
		}

		resize();
		gsap.ticker.add(tick);

		// Cleanup
		return () => {
			saveHmrState();

			disposed = true;
			cancelAnimationFrame(boundaryRefreshFrame);

			gsap.ticker.remove(tick);

			introTimeline?.kill();
			transition.kill();
			scrollContext?.revert();
			heroInput.destroy();
			releaseIntroScroll?.();
			releaseBoundary();

			resizeObserver.disconnect();
			visibilityObserver.disconnect();

			heroScene.dispose();

			section.style.removeProperty('--hero-decoration-opacity');
			section.style.removeProperty('pointer-events');
			heroCanvas.style.removeProperty('visibility');
			page.style.removeProperty('--content-reveal');
			page.style.removeProperty('--content-pointer-events');
			page.style.removeProperty('--intro-fullscreen-reveal');
			page.style.removeProperty('--intro-title-reveal');
			page.style.removeProperty('--intro-title-scale');
		};
	});
	const locale = getLocale();
	const text = $derived(copy[$locale]);
</script>

<section id="hero" class="hero" aria-labelledby="hero-title" bind:this={section}>
	<div class="hero-layout">
		<div class="hero-decoration">
			<div class="hero-glow" bind:this={glow}></div>

			<div class="hero-content">
				<h1 id="hero-title">
					{text.hero[0]}<br />
					{text.hero[1]}
				</h1>
			</div>

			<div class="hero-meta text-eyebrow">
				<span>DESIGNED TO MATTER.</span>
				<span>SCROLL TO EXPLORE ↓</span>
			</div>
		</div>

		<div class="hero-canvas" bind:this={heroCanvas}></div>
	</div>
</section>

<style>
	.hero {
		position: relative;
		height: 240svh;
	}

	@media (prefers-reduced-motion: no-preference) {
		/* Keep the transparent WebGL canvas above the overlapping Intro stacking context. */
		.hero {
			z-index: 2;
		}

		:global(#intro.intro) {
			z-index: 0;
		}
	}

	.hero-layout {
		position: sticky;
		top: var(--notice-height);
		z-index: 1;

		display: flex;
		width: 100%;
		height: var(--page-height);

		overflow: hidden;
		align-items: center;
		justify-content: center;
	}

	.hero-decoration {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		opacity: var(--hero-decoration-opacity, 1);
	}

	.hero-glow {
		position: absolute;
		inset: 0;
		z-index: 0;

		overflow: hidden;
		pointer-events: none;

		opacity: 0;
		background: radial-gradient(
			ellipse 48% 28% at 50% 72%,
			rgb(var(--hero-glow-color) / var(--hero-glow-opacity)),
			transparent 72%
		);
		transition: background 350ms ease;
	}

	.hero-content {
		position: absolute;
		z-index: 1;
		top: 12%;

		text-align: center;
		pointer-events: none;

		opacity: 0;
		transform: translateY(30px);

		transition:
			opacity 800ms ease,
			transform 800ms cubic-bezier(0.16, 1, 0.3, 1);
	}

	.hero-content h1 {
		margin: 0;

		font-size: clamp(36px, 4.5vw, 72px);
		font-weight: 600;
		line-height: 1.25;
		letter-spacing: -0.055em;
	}

	.hero-canvas {
		position: absolute;
		inset: 0;
		z-index: 2;

		opacity: 0;
	}

	.hero-canvas :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}

	.hero-meta {
		position: absolute;
		z-index: 1;

		right: var(--page-gutter);
		bottom: 6svh;
		left: var(--page-gutter);

		display: flex;
		justify-content: space-between;

		text-align: center;
		pointer-events: none;

		opacity: 0;
		transform: translateY(12px);

		transition:
			opacity 700ms ease 200ms,
			transform 700ms ease 200ms;
	}

	.hero:global(.intro-complete) .hero-canvas,
	.hero:global(.intro-complete) .hero-glow {
		opacity: 1;
	}

	.hero:global(.intro-complete) .hero-content {
		opacity: 1;
		transform: translateY(0);
	}

	.hero:global(.intro-complete) .hero-meta {
		opacity: 0.55;
		transform: translateY(0);
	}

	@media (max-width: 768px) {
		.hero-content {
			top: 15%;
			right: 7%;
			left: 7%;
		}

		.hero-content h1 {
			font-size: clamp(32px, 8vw, 48px);
		}

		.hero-meta {
			right: 7%;
			left: 7%;
			font-size: 9px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.hero {
			height: var(--page-height);
		}

		.hero-content,
		.hero-meta {
			transition: none;
		}
	}
</style>
