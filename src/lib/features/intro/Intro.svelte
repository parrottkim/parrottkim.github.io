<script lang="ts">
	import { gsap } from 'gsap';
	import { isPointerInViewport, listenForPointerExit } from '#lib/components/pointer/viewport.ts';
	import { videos } from '#lib/resources/index.ts';
	import { createIntroVideoRenderer } from './video-contours';

	const titleLines = ['좋은 경험을 만드는,', '이유를 담은 디자인.'];
	let videoPlaying = $state(false);

	function attachVideo(layer: HTMLElement) {
		const video = videos['intro-background'];
		if (!video || !CSS.supports('mask-image', 'url("#intro-title-mask")')) return;

		const motion = gsap.matchMedia();
		motion.add('(prefers-reduced-motion: no-preference)', () => {
			const image = layer.querySelector('canvas');
			const contours = layer.parentElement?.querySelector<HTMLElement>('.intro-title-contours');
			const fullscreen = layer.closest('.intro')?.querySelector<HTMLElement>('.intro-fullscreen');
			const lens = layer.parentElement?.querySelector<HTMLElement>('.intro-title-lens');
			if (!image || !contours || !fullscreen) return;

			let inView = false;
			let disposed = false;
			const renderer = createIntroVideoRenderer(video, image, contours, lens, fullscreen, () => {
				if (!disposed && inView && !document.hidden && !videoPlaying) videoPlaying = true;
			});
			if (!renderer) return;

			// Both filtered layers and the lens draw from the same video timeline.
			video.loop = true;
			video.muted = true;
			video.playsInline = true;
			fullscreen.append(video);
			const hover = new AbortController();
			const page = layer.closest('main');
			const root = document.documentElement;
			let currentRadius = 0;

			const hideLens = () => {
				currentRadius = 0;
				lens?.style.setProperty('clip-path', 'circle(0)');
				lens?.style.removeProperty('--intro-lens-opacity');
				lens?.removeAttribute('data-open');
				root.style.removeProperty('--intro-lens-progress');
				renderer.setLensVisible(false);
			};

			if (lens && window.matchMedia('(any-hover: hover) and (any-pointer: fine)').matches) {
				const options = { passive: true, signal: hover.signal };
				let pointer: { x: number; y: number } | null = null;

				const updateLens = (_time: number, deltaMs: number) => {
					if (!pointer || document.hidden || !videoPlaying || !inView) {
						hideLens();
						return;
					}
					const { left, top, width, height } = image.getBoundingClientRect();
					if (!width || !height || !image.clientWidth) {
						hideLens();
						return;
					}
					const x = pointer.x - left;
					const y = pointer.y - top;
					const maxRadius = Math.max(44, Math.min(window.innerWidth * 0.065, 104));
					const ready = page?.style.getPropertyValue('--content-pointer-events') !== 'none';
					// Begin closing before the lens reaches the canvas boundary.
					const edgeDistance = Math.max(0, Math.min(x, y, width - x, height - y));
					const edgeProgress = Math.min(1, edgeDistance / (maxRadius * 1.5));
					const edgeEase = edgeProgress * edgeProgress * (3 - 2 * edgeProgress);
					const targetRadius = ready ? Math.min(edgeDistance, maxRadius * edgeEase) : 0;
					const damping = 1 - Math.exp(-Math.max(0, Math.min(deltaMs, 50)) / 65);
					// Damping must never leave the visible circle beyond the current edge.
					currentRadius = Math.min(
						edgeDistance,
						currentRadius + (targetRadius - currentRadius) * damping
					);
					if (targetRadius === 0 && currentRadius < 0.3) {
						hideLens();
						return;
					}
					const scale = width / image.clientWidth;
					lens.style.clipPath = `circle(${currentRadius / scale}px at ${(x / width) * 100}% ${(y / height) * 100}%)`;
					lens.style.setProperty('--intro-lens-opacity', String(Math.min(1, currentRadius / 12)));
					lens.toggleAttribute('data-open', currentRadius > 0.3);
					root.style.setProperty('--intro-lens-progress', String(Math.min(1, currentRadius / 18)));
					renderer.setLensVisible(true);
				};

				const clearPointer = () => {
					pointer = null;
					hideLens();
				};
				const trackPointer = (event: PointerEvent) => {
					if (event.pointerType !== 'mouse' || !isPointerInViewport(event)) {
						clearPointer();
						return;
					}
					pointer = { x: event.clientX, y: event.clientY };
				};
				window.addEventListener('pointerover', trackPointer, options);
				window.addEventListener('pointermove', trackPointer, options);
				// Wheel coordinates also cover a stationary mouse during Hero handoff.
				window.addEventListener(
					'wheel',
					(event) => {
						if (!event.ctrlKey && isPointerInViewport(event))
							pointer = { x: event.clientX, y: event.clientY };
					},
					{ ...options, capture: true }
				);
				listenForPointerExit(clearPointer, options);
				gsap.ticker.add(updateLens);
				hover.signal.addEventListener(
					'abort',
					() => {
						gsap.ticker.remove(updateLens);
						hideLens();
					},
					{ once: true }
				);
			}

			const showFallback = () => {
				videoPlaying = false;
				hideLens();
				renderer.stop();
			};

			// Ignore a pending play() rejection when the observer has already paused playback.
			let playbackRequest = 0;
			const syncPlayback = () => {
				const request = ++playbackRequest;
				if (inView && !document.hidden && !disposed) {
					void video.play().then(
						() => {
							if (!disposed && request === playbackRequest && inView && !document.hidden)
								renderer.start();
						},
						() => {
							if (!disposed && request === playbackRequest) showFallback();
						}
					);
				} else {
					hideLens();
					renderer.stop();
					video.pause();
				}
			};

			const observer = new IntersectionObserver(([entry]) => {
				inView = entry.isIntersecting;
				syncPlayback();
			});
			observer.observe(fullscreen);
			video.addEventListener('error', showFallback);
			document.addEventListener('visibilitychange', syncPlayback);

			return () => {
				disposed = true;
				inView = false;
				playbackRequest++;
				hover.abort();
				observer.disconnect();
				video.removeEventListener('error', showFallback);
				document.removeEventListener('visibilitychange', syncPlayback);
				showFallback();
				renderer.destroy();
				video.pause();
				video.remove();
			};
		});

		return { destroy: () => motion.revert() };
	}
</script>

<section
	id="intro"
	class="intro portfolio-section page-container"
	aria-labelledby="intro-title"
	class:video-playing={videoPlaying}
>
	<div class="intro-fullscreen" aria-hidden="true">
		<canvas class="intro-fullscreen-filter"></canvas>
	</div>
	<h1 id="intro-title" class="intro-title">
		<span class="sr-only">{titleLines.join(' ')}</span>
		<div class="intro-title-contours" aria-hidden="true"></div>
		<svg width="100%" height="100%" aria-hidden="true">
			<defs>
				<g id="intro-title-glyphs">
					<text x="50%" y="0.94em" text-anchor="middle">{titleLines[0]}</text>
					<text x="50%" y="2.04em" text-anchor="middle">{titleLines[1]}</text>
				</g>
				<mask id="intro-title-mask" x="0" y="0" width="100%" height="100%">
					<use href="#intro-title-glyphs" fill="white" />
				</mask>
			</defs>
			<use class="intro-title-fill" href="#intro-title-glyphs" fill="currentColor" />
		</svg>
		<span class="intro-title-video" aria-hidden="true" use:attachVideo>
			<canvas class="intro-title-frame"></canvas>
		</span>
		<span class="intro-title-lens" aria-hidden="true">
			<span class="intro-title-video">
				<canvas class="intro-title-frame"></canvas>
			</span>
		</span>
	</h1>
</section>

<style>
	.intro {
		--intro-fullscreen-filter-opacity: 0.28;

		position: relative;
		isolation: isolate;
		display: grid;
		align-items: center;
		min-block-size: 100svh;
		padding-block: clamp(2rem, 6svh, 5rem);
	}

	/* Fullscreen Video */

	.intro-fullscreen {
		position: absolute;
		z-index: -1;
		inset-block-start: 0;
		inset-inline-start: 50%;
		inline-size: 100vw;
		block-size: 100svh;
		transform: translateX(-50%);
		pointer-events: none;
		overflow: hidden;
		opacity: 0;
		background: var(--hero-tunnel-background);
	}
	.intro-fullscreen :global(video) {
		position: absolute;
		inset: 0;
		inline-size: 100%;
		block-size: 100%;
		opacity: 0;
	}

	.intro-fullscreen-filter {
		position: absolute;
		inset: 0;
		display: block;
		inline-size: 100%;
		block-size: 100%;
		pointer-events: none;
		filter: grayscale(0.78);
		opacity: var(--intro-fullscreen-filter-opacity);
	}

	/* Typography */

	.intro-title {
		--contour-block-overhang: 0.7em;
		--contour-inline-overhang: var(--page-gutter);
		--contour-inline-fade: 12%;
		--contour-block-fade: 21%;
		--intro-frame-opacity: 0.72;
		--intro-frame-filter: grayscale(0.78) brightness(0.62);

		position: relative;
		isolation: isolate;
		block-size: 2.2em;
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(1.625rem, 10vw, 10.5rem);
		font-weight: 800;
		letter-spacing: -0.045em;
		transform-origin: center;
	}

	/* Shared Layer Geometry */

	.intro-title-contours,
	.intro-title > .intro-title-video .intro-title-frame,
	.intro-title-lens {
		position: absolute;
		inset-block-start: calc(-1 * var(--contour-block-overhang));
		inset-inline-start: calc(-1 * var(--contour-inline-overhang));
		inline-size: calc(100% + 2 * var(--contour-inline-overhang));
		block-size: calc(100% + 2 * var(--contour-block-overhang));
	}

	/* Contours */

	.intro-title-contours {
		z-index: -1;
		pointer-events: none;
		color: var(--accent);
		opacity: 0;
		mask-image:
			linear-gradient(
				to right,
				transparent,
				#000 var(--contour-inline-fade),
				#000 calc(100% - var(--contour-inline-fade)),
				transparent
			),
			linear-gradient(
				to bottom,
				transparent,
				#000 var(--contour-block-fade),
				#000 calc(100% - var(--contour-block-fade)),
				transparent
			);
		mask-composite: intersect;
	}

	.intro-title-contours :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}

	@media (max-width: 40rem) and (orientation: portrait) {
		.intro-title {
			--contour-block-overhang: clamp(3.5rem, 10svh, 6rem);
			--contour-block-fade: 19%;
		}
	}

	/* Masked Video */

	.intro-title-video {
		position: absolute;
		inset: 0;
		display: block;
		pointer-events: none;
		opacity: calc(var(--intro-title-reveal, 0) * var(--intro-frame-opacity));
	}

	.intro-title > .intro-title-video {
		overflow: clip;
		filter: var(--intro-frame-filter);
		mask: url('#intro-title-mask');
	}

	.intro-title-frame {
		display: block;
		opacity: 0;
		transition: opacity 220ms ease-out;
	}

	/* Interactive Lens */

	.intro-title-lens {
		pointer-events: none;
		background: currentColor;
		opacity: 0;
		clip-path: circle(0);
	}

	.intro-title-lens .intro-title-frame {
		inline-size: 100%;
		block-size: 100%;
	}

	/* Playback State */

	.video-playing .intro-title-contours:global([data-contours-ready]) {
		opacity: calc(var(--intro-title-reveal, 0) * 0.32);
	}

	.video-playing .intro-title-contours:global([data-contours-ready='cpu']) {
		animation: intro-contours-in 180ms ease-out;
	}

	@keyframes intro-contours-in {
		from {
			opacity: 0;
		}
	}

	.video-playing .intro-title-frame {
		opacity: 1;
	}

	.video-playing .intro-title-lens:global([data-active]) {
		opacity: var(--intro-lens-opacity, 0);
	}

	/* Dark Theme */

	:global([data-theme='dark']) .intro {
		--intro-fullscreen-filter-opacity: 0.34;
	}

	:global([data-theme='dark']) .intro-title {
		--intro-frame-opacity: 0.52;
		--intro-frame-filter: grayscale(0.78);
	}

	/* Motion */

	@media (prefers-reduced-motion: no-preference) {
		#intro-title-glyphs {
			transform-box: view-box;
			transform-origin: center;
			transform: scale(var(--intro-title-scale, 1));
		}

		.intro {
			margin-block-start: -100svh;
		}

		.video-playing .intro-fullscreen {
			opacity: var(--intro-fullscreen-reveal, 0);
		}

		.video-playing .intro-title-fill {
			opacity: var(--intro-title-reveal, 1);
		}

		.video-playing .intro-title > .intro-title-video {
			opacity: calc(var(--intro-title-reveal, 1) * var(--intro-frame-opacity));
		}
	}
</style>
