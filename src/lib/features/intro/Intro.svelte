<script lang="ts">
	import { gsap } from 'gsap';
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
			const contours =
				layer.parentElement?.querySelector<HTMLCanvasElement>('.intro-title-contours');
			const fullscreen = layer.closest('.intro')?.querySelector<HTMLElement>('.intro-fullscreen');
			const lens = layer.parentElement?.querySelector<HTMLElement>('.intro-title-lens');
			const title = layer.parentElement;
			const cover = title?.querySelector<SVGSVGElement>('.intro-title-cover');
			const outsideMask = title?.querySelector<SVGMaskElement>('#intro-title-outside-mask');
			const maskRect = cover?.querySelector<SVGRectElement>('.intro-mask-bounds');
			const coverRect = cover?.querySelector<SVGRectElement>('.intro-mask-cover');
			if (
				!image ||
				!contours ||
				!fullscreen ||
				!title ||
				!cover ||
				!outsideMask ||
				!maskRect ||
				!coverRect
			)
				return;

			let inView = false;
			let disposed = false;
			const renderer = createIntroVideoRenderer(video, image, contours, lens, fullscreen, () => {
				if (!disposed && inView && !document.hidden && !videoPlaying) videoPlaying = true;
			});
			if (!renderer) return;

			// The cover SVG has the same viewport as the title SVG. Extend only its
			// inverse-mask rectangle to the actual full-bleed video bounds.
			function updateMaskBounds() {
				const full = fullscreen!.getBoundingClientRect();
				const matrix = cover!.getScreenCTM();
				if (!full.width || !full.height || !matrix) return;
				// Convert screen coordinates into the cover SVG's local user units.
				const inverse = matrix.inverse();
				const topLeft = new DOMPoint(full.left, full.top).matrixTransform(inverse);
				const bottomRight = new DOMPoint(full.right, full.bottom).matrixTransform(inverse);
				const bounds = {
					x: topLeft.x,
					y: topLeft.y,
					width: bottomRight.x - topLeft.x,
					height: bottomRight.y - topLeft.y
				};
				if (
					!Object.values(bounds).every(Number.isFinite) ||
					bounds.width <= 0 ||
					bounds.height <= 0
				)
					return;
				for (const element of [outsideMask!, maskRect!, coverRect!]) {
					for (const [key, value] of Object.entries(bounds)) {
						element.setAttribute(key, String(value));
					}
				}
			}

			const maskResize = new ResizeObserver(updateMaskBounds);
			maskResize.observe(fullscreen);
			maskResize.observe(title);
			updateMaskBounds();

			// The fullscreen layer and the masked canvas share one decoder and one timeline.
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
					if (event.pointerType !== 'mouse') {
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
						if (!event.ctrlKey) pointer = { x: event.clientX, y: event.clientY };
					},
					{ ...options, capture: true }
				);
				document.documentElement.addEventListener('pointerleave', clearPointer, options);
				window.addEventListener('pointercancel', clearPointer, options);
				window.addEventListener('blur', clearPointer, options);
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
				maskResize.disconnect();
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
		<canvas class="intro-fullscreen-blur"></canvas>
	</div>
	<h1 id="intro-title" class="intro-title">
		<span class="sr-only">{titleLines.join(' ')}</span>
		<svg class="intro-title-cover" width="100%" height="100%" aria-hidden="true">
			<defs>
				<mask
					id="intro-title-outside-mask"
					maskUnits="userSpaceOnUse"
					maskContentUnits="userSpaceOnUse"
					x="0"
					y="0"
					width="0"
					height="0"
				>
					<rect class="intro-mask-bounds" x="0" y="0" width="0" height="0" fill="white" />
					<use href="#intro-title-glyphs" fill="black" />
				</mask>
			</defs>
			<rect
				class="intro-mask-cover"
				x="0"
				y="0"
				width="0"
				height="0"
				fill="var(--background)"
				mask="url(#intro-title-outside-mask)"
			/>
		</svg>
		<canvas class="intro-title-contours" aria-hidden="true"></canvas>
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
		--intro-fullscreen-tint: 25%;
		--intro-fullscreen-focus: radial-gradient(
			ellipse 85% 70% at center,
			transparent 30%,
			rgb(0 0 0 / 35%) 60%,
			#000 100%
		);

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
		display: block;
		inline-size: 100%;
		block-size: 100%;
		object-fit: cover;
		object-position: center;
	}

	/* Only the low-resolution, pre-blurred frame is masked. */
	.intro-fullscreen-blur {
		position: absolute;
		inset: 0;
		z-index: 1;
		display: block;
		inline-size: 100%;
		block-size: 100%;
		pointer-events: none;
		mask-image: var(--intro-fullscreen-focus);
	}

	.intro-fullscreen::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 2;
		pointer-events: none;

		background: color-mix(
			in srgb,
			var(--hero-tunnel-background) var(--intro-fullscreen-tint),
			transparent
		);

		mask-image: var(--intro-fullscreen-focus);
	}

	/* Typography */

	.intro-title {
		--contour-block-overhang: 0.7em;
		--contour-inline-overhang: var(--page-gutter);
		--intro-frame-opacity: 0.72;
		--intro-frame-filter: brightness(0.62);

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

	.intro-title-cover {
		position: absolute;
		inset: 0;
		z-index: -2;
		overflow: visible;
		pointer-events: none;
		opacity: 0;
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
			linear-gradient(to right, transparent, #000 17%, #000 83%, transparent),
			linear-gradient(to bottom, transparent, #000 28%, #000 72%, transparent);
		mask-composite: intersect;
	}

	/* Masked Video */

	.intro-title-video {
		position: absolute;
		inset: 0;
		display: block;
		pointer-events: none;
		opacity: calc(var(--intro-video-reveal, 0) * var(--intro-frame-opacity));
	}

	.intro-title > .intro-title-video {
		mask: url('#intro-title-mask');
	}

	.intro-title-frame {
		display: block;
		filter: var(--intro-frame-filter);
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

	.video-playing .intro-title-contours {
		opacity: calc(var(--intro-video-reveal, 0) * 0.32);
	}

	.video-playing .intro-title-frame {
		opacity: 1;
	}

	.video-playing .intro-title-lens:global([data-active]) {
		opacity: var(--intro-lens-opacity, 0);
	}

	/* Dark Theme */

	:global([data-theme='dark']) .intro {
		--intro-fullscreen-tint: 35%;
	}

	:global([data-theme='dark']) .intro-title {
		--intro-frame-opacity: 0.52;
		--intro-frame-filter: none;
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

		.video-playing .intro-title-cover {
			opacity: var(--intro-mask-progress, 0);
		}

		.video-playing .intro-title-fill {
			opacity: var(--intro-title-reveal, 1);
		}

		.video-playing .intro-title > .intro-title-video {
			opacity: calc(var(--intro-title-reveal, 1) * var(--intro-frame-opacity));
		}
	}
</style>
