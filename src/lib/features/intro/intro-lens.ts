import { gsap } from 'gsap';
import { MathUtils } from 'three';
import { isPointerInViewport, listenForPointerExit } from '#lib/components/pointer/viewport.ts';

const lensSettings = {
	minRadius: 44,
	maxRadius: 104,
	radiusVw: 6.5,
	edgeFade: 1.5,
	smoothingMs: 65
};

export function bindIntroLens(
	lens: HTMLElement,
	image: HTMLCanvasElement,
	canShow: () => boolean,
	setVisible: (visible: boolean) => void
) {
	const controller = new AbortController();
	const options = { passive: true, signal: controller.signal };
	const page = lens.closest('main');
	const root = document.documentElement;
	let pointer: { x: number; y: number } | undefined;
	let radius = 0;

	function hide() {
		radius = 0;
		lens.style.clipPath = 'circle(0)';
		lens.style.removeProperty('--intro-lens-opacity');
		lens.removeAttribute('data-open');
		root.style.removeProperty('--intro-lens-progress');
		setVisible(false);
	}

	function update(_time: number, deltaMs: number) {
		if (!pointer || document.hidden || !canShow()) {
			hide();
			return;
		}

		const { left, top, width, height } = image.getBoundingClientRect();
		if (!width || !height || !image.clientWidth) {
			hide();
			return;
		}
		const x = pointer.x - left;
		const y = pointer.y - top;
		const ready = page?.style.getPropertyValue('--content-pointer-events') !== 'none';
		const maxRadius = gsap.utils.clamp(
			lensSettings.minRadius,
			lensSettings.maxRadius,
			(window.innerWidth * lensSettings.radiusVw) / 100
		);
		const edge = Math.max(0, Math.min(x, y, width - x, height - y));
		const edgeEase = MathUtils.smoothstep(edge, 0, maxRadius * lensSettings.edgeFade);
		const target = ready ? Math.min(edge, maxRadius * edgeEase) : 0;
		const elapsed = gsap.utils.clamp(0, 50, deltaMs);
		const damping = 1 - Math.exp(-elapsed / lensSettings.smoothingMs);

		// The lens must stay inside the canvas even while its radius is easing.
		radius = Math.min(edge, radius + (target - radius) * damping);
		if (target === 0 && radius < 0.3) {
			hide();
			return;
		}
		const scale = width / image.clientWidth;
		lens.style.clipPath = `circle(${radius / scale}px at ${(x / width) * 100}% ${(y / height) * 100}%)`;
		lens.style.setProperty('--intro-lens-opacity', String(Math.min(1, radius / 12)));
		lens.toggleAttribute('data-open', radius > 0.3);
		root.style.setProperty('--intro-lens-progress', String(Math.min(1, radius / 18)));
		setVisible(true);
	}

	function clearPointer() {
		pointer = undefined;
		hide();
	}

	function trackPointer(event: PointerEvent) {
		if (event.pointerType !== 'mouse' || !isPointerInViewport(event)) {
			clearPointer();
			return;
		}
		pointer = { x: event.clientX, y: event.clientY };
	}

	window.addEventListener('pointerover', trackPointer, options);
	window.addEventListener('pointermove', trackPointer, options);
	// Wheel coordinates cover a stationary pointer during the Hero handoff.
	window.addEventListener(
		'wheel',
		(event) => {
			if (!event.ctrlKey && isPointerInViewport(event)) {
				pointer = { x: event.clientX, y: event.clientY };
			}
		},
		{ ...options, capture: true }
	);
	listenForPointerExit(clearPointer, options);
	gsap.ticker.add(update);

	return {
		hide,
		destroy() {
			controller.abort();
			gsap.ticker.remove(update);
			hide();
		}
	};
}
