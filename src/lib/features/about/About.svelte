<script lang="ts">
	import { onMount } from 'svelte';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/ScrollTrigger';

	let about: HTMLElement;
	let layout: HTMLDivElement;
	let lead: HTMLParagraphElement;

	onMount(() => {
		const page = about.closest('main');
		if (!page) return;

		gsap.registerPlugin(ScrollTrigger);

		const motion = gsap.matchMedia();
		motion.add('(prefers-reduced-motion: no-preference)', () => {
			const words = lead.querySelectorAll('span');
			gsap.fromTo(
				words,
				{ '--word-highlight': '0%' },
				{
					'--word-highlight': '100%',
					duration: 1,
					stagger: 1,
					ease: 'none',
					scrollTrigger: {
						trigger: lead,
						start: 'top 85%',
						end: 'clamp(bottom 15%)',
						scrub: true
					}
				}
			);

			let shown = false;
			const reveal = gsap.fromTo(
				layout,
				{ opacity: 0, y: 32 },
				{
					opacity: 1,
					y: 0,
					duration: 0.38,
					ease: 'power2.out',
					paused: true,
					onReverseComplete: () => about.removeAttribute('data-reveal-started')
				}
			);

			function setShown(nextShown: boolean) {
				if (nextShown === shown) return;
				shown = nextShown;
				if (nextShown) {
					about.setAttribute('data-reveal-started', '');
					reveal.play();
				} else if (reveal.progress() > 0) {
					reveal.reverse();
				} else {
					reveal.pause();
					about.removeAttribute('data-reveal-started');
				}
			}

			function sync({ start }: ScrollTrigger) {
				setShown(window.scrollY >= start);
			}

			const trigger = ScrollTrigger.create({
				trigger: about,
				start: 'top 90%',
				end: 'max',
				onUpdate: sync,
				onRefresh: sync
			});

			function reset() {
				shown = about.getBoundingClientRect().top < 0;
				about.toggleAttribute('data-reveal-started', shown);
				reveal.pause().totalProgress(shown ? 1 : 0, true);
				sync(trigger);
			}

			function leave() {
				setShown(false);
			}

			reset();
			page.addEventListener('hero-reveal-start', reset);
			page.addEventListener('hero-reveal-leave', leave);

			return () => {
				page.removeEventListener('hero-reveal-start', reset);
				page.removeEventListener('hero-reveal-leave', leave);
				about.removeAttribute('data-reveal-started');
			};
		});

		return () => motion.revert();
	});
</script>

<section class="about portfolio-section" aria-labelledby="about-title" bind:this={about}>
	<div class="page-container">
		<div class="about-layout" bind:this={layout}>
			<div class="about-media">
				<img src="https://picsum.photos/400" alt="" />
			</div>

			<div class="about-content">
				<h2 id="about-title" class="about-title text-eyebrow">ABOUT ME</h2>

				<p class="about-lead" bind:this={lead}>
					<span>안녕하세요,</span>
					<span>김현진입니다.</span><br />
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
				<div class="about-description">
					<p>
						좋은 사용자 경험은 완성도 높은 구현과 함께한다고 생각합니다. 읽기 쉬운 코드와 간결한
						아키텍처를 지향하며, 더 나은 해결책을 고민하고 제안합니다.
					</p>

					<p>
						서로의 관점을 존중하며, 대화를 통해 더 나은 방향을 함께 찾아가는 과정을 중요하게
						생각합니다.
					</p>
				</div>
			</div>
		</div>
	</div>
</section>

<style>
	.about {
		padding-block-end: var(--section-spacing);
	}

	@media (prefers-reduced-motion: no-preference) {
		.about:not([data-reveal-started]) {
			visibility: hidden;
		}
	}

	.about-layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
		gap: 32px;
		align-items: stretch;
	}

	.about-media {
		width: 100%;
		aspect-ratio: 1;
		overflow: hidden;
	}

	.about-media img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: center;
	}

	.about-content {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding-block: 2rem;
	}

	.about-title {
		margin: 0;
		font-weight: 400;
	}

	.about-lead {
		--word-base: color-mix(in srgb, var(--foreground) 25%, var(--background));

		margin: auto 0 0;

		font-size: var(--font-size-h3);
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.035em;
		word-break: keep-all;
	}

	.about-lead span {
		display: inline-block;
		color: color-mix(in srgb, var(--word-base), var(--foreground) var(--word-highlight, 0%));
	}

	.about-description {
		margin-top: 32px;
		color: color-mix(in srgb, var(--muted) 85%, var(--foreground));
		font-size: clamp(1rem, 1.2vw, 1.125rem);
		word-break: keep-all;
	}

	.about-description p {
		margin: 0;
	}

	.about-description p + p {
		margin-top: 1.25rem;
	}

	@media (max-width: 768px) {
		.about-layout {
			grid-template-columns: 1fr;
			gap: 32px;
		}

		.about-media {
			width: clamp(9rem, 40vw, 14rem);
			max-width: 100%;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.about-lead span {
			--word-highlight: 100% !important;
		}
	}
</style>
