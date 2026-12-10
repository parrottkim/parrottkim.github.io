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
	progress: { follow: 0.25, settle: 0.4 }
};

export function createWorksProgress(initial: number, render: (value: number) => void) {
	const frame = { value: initial };
	let target = initial;
	let settling: gsap.core.Tween | undefined;
	const update = () => render(frame.value);
	const follow = gsap.quickTo(frame, 'value', {
		duration: worksTiming.progress.follow,
		ease: 'power2.out',
		onUpdate: update
	});

	function stopSettling() {
		settling?.kill();
		settling = undefined;
	}

	function pause() {
		follow.tween.pause();
		stopSettling();
		target = frame.value;
	}

	return {
		set(value: number, mode: 'instant' | 'follow' | 'settle') {
			if (mode === 'instant') {
				pause();
				frame.value = target = value;
				update();
				return;
			}

			if (value === target) return;
			target = value;
			stopSettling();
			if (mode === 'follow') {
				follow(value, frame.value);
				return;
			}

			follow.tween.pause();
			settling = gsap.to(frame, {
				value,
				duration: worksTiming.progress.settle,
				ease: 'sine.inOut',
				overwrite: false,
				onUpdate: update
			});
		},
		pause,
		destroy() {
			pause();
			follow.tween.kill();
		}
	};
}

export function getProjectIndex(progress: number) {
	const clamped = Math.min(Math.max(progress, 0), 1);
	return Math.min(Math.floor(clamped * projects.length), projects.length - 1);
}

export function getProjectProgress(progress: number, enteredAt: number, index: number) {
	// The first project shares its resting scale with the end of the cover reveal.
	const distance = index === 0 ? Math.max(0, progress) : Math.abs(progress - enteredAt);
	return Math.min(1, distance * projects.length);
}

export function getProjectPullback(progress: number, enteredAt: number, index: number) {
	return -0.085 * getProjectProgress(progress, enteredAt, index);
}

export function getFeaturedStack(stack: Project['stack']) {
	return Object.values(stack).flatMap((technologies) => technologies.slice(0, 1));
}
