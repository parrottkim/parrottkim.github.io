import { gsap } from 'gsap';
import { projects, type Project } from '#lib/data/projects.ts';

export type PhonePose = { angle: number; lean: number; pitch: number; pullback: number };

export const FRONT_PHONE_POSE: PhonePose = { angle: 0, lean: 0, pitch: 0, pullback: 0 };

export const worksTiming = {
	coverTitleDelay: 0.45,
	entry: { drawing: 2.1, turn: 0.86, solid: 0.46, fill: 0.18 },
	projectChange: {
		duration: 1.25,
		titleWipe: 0.32,
		turns: 3,
		leanDegrees: 15,
		pitchDegrees: -7.5,
		digit: 0.14,
		digitStagger: 0.045
	},
	progress: { follow: 0.25 }
};

export function createWorksProgress(initial: number, render: (value: number) => void) {
	const frame = { value: initial };
	let target = initial;
	const update = () => render(frame.value);
	const follow = gsap.quickTo(frame, 'value', {
		duration: worksTiming.progress.follow,
		ease: 'power2.out',
		onUpdate: update
	});

	return {
		set(value: number, mode: 'instant' | 'follow') {
			if (mode === 'instant') {
				follow.tween.pause();
				frame.value = target = value;
				update();
				return;
			}

			if (value === target) return;
			target = value;
			follow(value, frame.value);
		},
		destroy() {
			follow.tween.kill();
		}
	};
}

export function getProjectStop(index: number) {
	return index / Math.max(1, projects.length - 1);
}

export function getProjectIndex(progress: number, currentIndex?: number, tolerance = 0) {
	const lastIndex = projects.length - 1;
	const scaled = gsap.utils.clamp(0, 1, progress) * lastIndex;
	const epsilon = tolerance * lastIndex;
	const forward = Math.min(lastIndex, Math.floor(scaled + epsilon));
	const backward = Math.max(0, Math.ceil(scaled - epsilon));

	if (currentIndex === undefined || forward > currentIndex) return forward;
	if (backward < currentIndex) return backward;
	return currentIndex;
}

export function getProjectProgress(progress: number, enteredAt: number, index: number) {
	// The first project shares its resting scale with the end of the cover reveal.
	const distance = index === 0 ? Math.max(0, progress) : Math.abs(progress - enteredAt);
	return Math.min(1, distance * Math.max(1, projects.length - 1));
}

export function getProjectPullback(progress: number, enteredAt: number, index: number) {
	return -0.085 * getProjectProgress(progress, enteredAt, index);
}

export function getFeaturedStack(stack: Project['stack'], limit = Infinity) {
	return Object.values(stack)
		.flatMap((technologies) => technologies.slice(0, 1))
		.slice(0, limit);
}
