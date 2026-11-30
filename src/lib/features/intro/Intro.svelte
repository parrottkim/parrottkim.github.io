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
			if (!image || !contours) return;
			const renderer = createIntroVideoRenderer(video, image, contours);
			if (!renderer) return;

			video.loop = true;
			layer.append(video);
			let inView = false;

			const showFallback = () => {
				videoPlaying = false;
				renderer.stop();
			};

			const syncPlayback = () => {
				if (inView && !document.hidden) {
					void video.play().then(() => {
						if (inView && !document.hidden) renderer.start();
					}, showFallback);
				} else {
					renderer.stop();
					video.pause();
				}
			};

			function showVideo() {
				videoPlaying = true;
			}

			const observer = new IntersectionObserver(([entry]) => {
				inView = entry.isIntersecting;
				syncPlayback();
			});
			observer.observe(layer);
			video.addEventListener('playing', showVideo);
			video.addEventListener('error', showFallback);
			document.addEventListener('visibilitychange', syncPlayback);

			return () => {
				inView = false;
				observer.disconnect();
				video.removeEventListener('playing', showVideo);
				video.removeEventListener('error', showFallback);
				document.removeEventListener('visibilitychange', syncPlayback);
				renderer.destroy();
				video.pause();
				video.remove();
				showFallback();
			};
		});

		return { destroy: () => motion.revert() };
	}
</script>

<section class="intro portfolio-section" class:video-playing={videoPlaying} id="intro">
	<div class="page-container">
		<header class="intro-content">
			<h1 class="intro-title">
				<span class="sr-only">{titleLines.join(' ')}</span>
				<canvas class="intro-title-contours" aria-hidden="true"></canvas>
				<svg class="intro-title-art" width="100%" height="100%" aria-hidden="true">
					<defs>
						<g id="intro-title-glyphs">
							<text x="50%" y="0.94em" text-anchor="middle">{titleLines[0]}</text>
							<text x="50%" y="2.04em" text-anchor="middle">{titleLines[1]}</text>
						</g>
						<mask id="intro-title-mask" x="0" y="0" width="100%" height="100%">
							<use href="#intro-title-glyphs" fill="white" />
						</mask>
					</defs>
					<use href="#intro-title-glyphs" fill="currentColor" />
				</svg>
				<span class="intro-title-video" aria-hidden="true" use:attachVideo>
					<canvas class="intro-title-frame"></canvas>
				</span>
			</h1>

			<p class="intro-description">
				사용자의 관점에서 문제를 바라보고,<br />아이디어를 명확한 구조와 직관적인 인터페이스로
				풀어냅니다.
			</p>
		</header>
	</div>
</section>

<style>
	.intro {
		display: grid;
		align-items: center;
		min-block-size: 100svh;
		padding-block: clamp(2rem, 6svh, 5rem);
	}

	@media (prefers-reduced-motion: no-preference) {
		.intro {
			margin-block-start: -100svh;
		}

		.intro-title {
			transform: scale(var(--intro-title-scale, 1));
		}

		.intro-description {
			opacity: var(--intro-description-reveal, 1);
			transform: translateY(calc((1 - var(--intro-description-reveal, 1)) * 10px));
		}
	}

	.intro-content {
		--title-size: clamp(1.625rem, 10vw, 10.5rem);
		text-align: center;
	}

	.intro-title {
		--contour-block-overhang: 0.7em;
		--contour-inline-overhang: var(--page-gutter);
		position: relative;
		isolation: isolate;
		block-size: 2.2em;
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--title-size);
		font-weight: 800;
		letter-spacing: -0.045em;
		transform-origin: center;
	}

	.intro-title-art {
		display: block;
	}

	.intro-title-contours,
	.intro-title-frame {
		position: absolute;
		inset-block-start: calc(-1 * var(--contour-block-overhang));
		inset-inline-start: calc(-1 * var(--contour-inline-overhang));
		inline-size: calc(100% + 2 * var(--contour-inline-overhang));
		block-size: calc(100% + 2 * var(--contour-block-overhang));
	}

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

	.video-playing .intro-title-contours {
		opacity: calc(var(--intro-video-reveal, 0) * 0.42);
	}

	.intro-title-video {
		position: absolute;
		inset: 0;
		display: block;
		pointer-events: none;
		mask: url('#intro-title-mask');
		opacity: calc(var(--intro-video-reveal, 0) * 0.72);
	}

	.intro-title-video :global(video) {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		opacity: 0;
	}

	.intro-title-frame {
		display: block;
		filter: brightness(0.62);
		opacity: 0;
		transition: opacity 220ms ease-out;
	}

	.video-playing .intro-title-frame {
		opacity: 1;
	}

	:global([data-theme='dark']) .intro-title-frame {
		filter: none;
	}

	:global([data-theme='dark']) .intro-title-video {
		opacity: calc(var(--intro-video-reveal, 0) * 0.52);
	}

	.intro-description {
		max-inline-size: 36rem;
		margin-block-start: clamp(1rem, 2vw, 2rem);
		margin-inline: auto;
		font-size: clamp(1rem, 1.2vw, 1.125rem);
	}
</style>
