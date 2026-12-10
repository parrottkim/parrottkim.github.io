import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { takeManifestoRenderer } from '#lib/resources/index.ts';
import { bindManifestoTexture } from './manifesto-texture';

export function bindManifesto(
	section: HTMLElement,
	host: HTMLElement,
	question: HTMLParagraphElement,
	words: NodeListOf<Element>
) {
	gsap.registerPlugin(ScrollTrigger);

	const texture = bindManifestoTexture(host, section, takeManifestoRenderer());
	const visualProgress = { value: 0 };
	const terrainDuration = 1.25;
	const fillProgress = gsap.utils.mapRange(0.22, 0.83, 0, 1);

	function renderProgress(value: number) {
		texture.setRevealProgress(value);

		const contourFill = gsap.utils.clamp(0, 1, fillProgress(value));
		question.style.setProperty('--contour-fill', `${contourFill * 100}%`);
	}

	const sequence = gsap
		.timeline({
			scrollTrigger: {
				trigger: section,
				start: 'top 60%',
				end: 'center 45%',
				scrub: true,
				invalidateOnRefresh: true,

				onEnter: () => {
					section.setAttribute('data-reveal-started', '');
				},

				onEnterBack: () => {
					section.setAttribute('data-reveal-started', '');
				},

				onLeaveBack: () => {
					section.removeAttribute('data-reveal-started');
				},

				onRefresh: (self) => {
					section.toggleAttribute('data-reveal-started', self.progress > 0);
				}
			},

			onUpdate(this: gsap.core.Timeline) {
				renderProgress(visualProgress.value);

				const reflection = gsap.utils.clamp(
					0,
					1,
					(this.time() - terrainDuration) / Math.max(this.duration() - terrainDuration, 0.001)
				);

				texture.setReflectionProgress(reflection);
			}
		})
		.set(
			words,
			{
				autoAlpha: 0,
				yPercent: 42,
				rotationX: -28,
				transformPerspective: 1200
			},
			0
		)
		.to(
			visualProgress,
			{
				value: 1,
				duration: terrainDuration,
				ease: 'none'
			},
			0
		)
		.to(
			question,
			{
				autoAlpha: 0,
				yPercent: -13,
				duration: 0.28,
				ease: 'power2.in'
			},
			terrainDuration + 0.22
		)
		.to(
			words,
			{
				autoAlpha: 1,
				yPercent: 0,
				rotationX: 0,
				duration: 0.49,
				stagger: 0.08,
				ease: 'power3.out'
			},
			terrainDuration + 0.52
		);

	const trigger = sequence.scrollTrigger;

	renderProgress(visualProgress.value);

	return {
		destroy() {
			trigger?.kill();
			sequence.kill();
			texture.destroy();

			question.style.removeProperty('--contour-fill');
			section.removeAttribute('data-reveal-started');
		}
	};
}
