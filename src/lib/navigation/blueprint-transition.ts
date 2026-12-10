import { tick } from 'svelte';
import { gsap } from 'gsap';
import { isScrollLocked, lockScroll } from '#lib/scroll/scroll.ts';

export type TransitionDirection = 'forward' | 'back';
export type BlueprintFrame = { fill: number; reveal: number };

export type TransitionBlock = {
	cover(direction: TransitionDirection, number: string): Promise<void>;
	hold(direction: TransitionDirection, number: string): void;
	reveal(): Promise<void>;
	reset(): void;
};

type SurfaceOptions = {
	target: HTMLElement;
	block: TransitionBlock;
	setFrame: (frame: BlueprintFrame | null) => void;
	available?: () => boolean;
};

const properties = [
	'--blueprint-draw',
	'--blueprint-fill',
	'--blueprint-reveal',
	'--blueprint-content-visibility'
] as const;

export function createBlueprintSurface({ target, block, setFrame, available }: SurfaceOptions) {
	const frame: BlueprintFrame = { fill: 1, reveal: 1 };
	let saved: { value: string; priority: string }[] | undefined;
	let animation: gsap.core.Timeline | undefined;
	let disposed = false;

	function render() {
		if (!saved || disposed) return;
		target.style.setProperty('--blueprint-draw', '1');
		target.style.setProperty('--blueprint-fill', String(frame.fill));
		target.style.setProperty('--blueprint-reveal', String(frame.reveal));
		target.style.setProperty('--blueprint-content-visibility', frame.reveal > 0 ? 'visible' : 'hidden');
		setFrame({ ...frame });
	}

	function prepare(value: number) {
		if (disposed) return;
		saved ??= properties.map((property) => ({
			value: target.style.getPropertyValue(property),
			priority: target.style.getPropertyPriority(property)
		}));
		frame.fill = frame.reveal = value;
		render();
	}

	function reset() {
		animation?.kill();
		animation = undefined;
		block.reset();
		if (!saved) return;

		for (const [index, property] of properties.entries()) {
			const { value, priority } = saved[index];
			if (value) target.style.setProperty(property, value, priority);
			else target.style.removeProperty(property);
		}
		saved = undefined;
		setFrame(null);
	}

	function animate(solid: boolean) {
		if (!saved || disposed) return Promise.resolve();

		return new Promise<void>((resolve) => {
			const timeline = gsap.timeline({
				paused: true,
				onUpdate: render,
				onComplete: resolve,
				onInterrupt: resolve
			});
			animation = timeline;
			const fill = { fill: solid ? 1 : 0, duration: 0.14, ease: 'power2.inOut' };
			const reveal = { reveal: solid ? 1 : 0, duration: 0.26, ease: 'sine.inOut' };

			if (solid) timeline.to(frame, fill).to(frame, reveal);
			else timeline.to(frame, reveal).to(frame, fill);
			timeline.play();
		}).finally(() => {
			animation = undefined;
		});
	}

	return {
		block,
		available: () => !disposed && target.isConnected && (available?.() ?? true),
		async toBlueprint() {
			prepare(1);
			await tick();
			await animate(false);
		},
		prepareBlueprint: () => prepare(0),
		async toSolid() {
			await animate(true);
			reset();
		},
		reset,
		dispose() {
			reset();
			disposed = true;
		}
	};
}

export type TransitionSurface = ReturnType<typeof createBlueprintSurface>;

type TransitionOptions = {
	direction: TransitionDirection;
	projectNumber: string;
	from?: TransitionSurface;
	swap: () => Promise<TransitionSurface | undefined>;
};

// The caller owns navigation and guarantees one transition at a time.
export async function runCaseStudyTransition({ direction, projectNumber, from, swap }: TransitionOptions) {
	if (
		typeof window === 'undefined' ||
		window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
		!from?.available()
	) {
		await swap();
		return;
	}

	let to: TransitionSurface | undefined;
	let release: (() => void) | undefined;
	let swapStarted = false;

	function acquireScroll() {
		if (!release && !isScrollLocked()) release = lockScroll();
	}

	function releaseScroll() {
		const unlock = release;
		release = undefined;
		unlock?.();
	}

	async function exchange() {
		releaseScroll();
		swapStarted = true;
		to = await swap();
		acquireScroll();
	}

	try {
		acquireScroll();
		await from.toBlueprint();
		if (!from.available()) {
			await exchange();
			return;
		}
		await from.block.cover(direction, projectNumber);
		await exchange();

		if (!to?.available()) return;
		to.block.hold(direction, projectNumber);
		to.prepareBlueprint();
		await tick();
		from.reset();
		await to.block.reveal();
		await to.toSolid();
	} catch (error) {
		// A failed visual effect must not prevent the route from changing.
		if (!swapStarted) await exchange();
		throw error;
	} finally {
		from.reset();
		to?.reset();
		releaseScroll();
	}
}
