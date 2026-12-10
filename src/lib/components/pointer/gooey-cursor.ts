import { isPointerInViewport, listenForPointerExit } from './viewport';

const NS = 'http://www.w3.org/2000/svg';

const NATIVE_TARGET =
	'a[href], button, input, textarea, select, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [data-native-cursor]';

const ACTIVE_LENS = '.intro.video-playing .intro-title-lens[data-active]';

const ACTIVE_CLASS = 'gooey-cursor-active';

const trail = [
	{ radius: 8.5, delayMs: 0, smoothingMs: 0 },
	{ radius: 7, delayMs: 14, smoothingMs: 10 },
	{ radius: 5.2, delayMs: 28, smoothingMs: 14 },
	{ radius: 3.5, delayMs: 42, smoothingMs: 18 }
];
const BLUR = 2.5;
const FILTER_PAD = 12;
const MAX_DELAY = Math.max(...trail.map((dot) => dot.delayMs));
const SNAP_THRESHOLD = 0.08;

// Click animation
const PULSE_DURATION = 280;
const PULSE_SCALE = 1.05;

let nextId = 0;

type Point = {
	x: number;
	y: number;
	t: number;
};

function svgElement<K extends keyof SVGElementTagNameMap>(
	tag: K,
	attrs: Record<string, string | number> = {}
) {
	const el = document.createElementNS(NS, tag);

	for (const [key, value] of Object.entries(attrs)) {
		el.setAttribute(key, String(value));
	}

	return el;
}

export function mountGooeyCursor(layer: HTMLElement) {
	const motion = matchMedia(
		'(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)'
	);

	const controller = new AbortController();

	const options = {
		passive: true,
		signal: controller.signal
	};

	const capture = {
		...options,
		capture: true
	};

	const root = document.documentElement;
	const id = `gooey-cursor-${++nextId}`;

	// SVG
	const svg = svgElement('svg', {
		width: '100%',
		height: '100%',
		'aria-hidden': 'true',
		focusable: 'false'
	});

	svg.style.cssText = 'display:block;overflow:hidden;pointer-events:none;';

	// Gooey filter
	const defs = svgElement('defs');

	const filter = svgElement('filter', {
		id,
		filterUnits: 'userSpaceOnUse',
		x: 0,
		y: 0,
		width: 1,
		height: 1,
		'color-interpolation-filters': 'sRGB'
	});

	filter.append(
		svgElement('feGaussianBlur', {
			in: 'SourceGraphic',
			stdDeviation: BLUR,
			result: 'soft'
		}),
		svgElement('feColorMatrix', {
			in: 'soft',
			type: 'matrix',
			values: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8'
		})
	);

	defs.append(filter);

	const group = svgElement('g', {
		filter: `url(#${id})`,
		fill: 'currentColor',
		visibility: 'hidden'
	});

	const dots = trail.map((settings) => ({
		...settings,
		x: 0,
		y: 0,
		node: svgElement('circle', {
			cx: 0,
			cy: 0,
			r: settings.radius
		})
	}));

	// Draw smaller dots first.
	for (let i = dots.length - 1; i >= 0; i--) {
		group.append(dots[i].node);
	}

	svg.append(defs, group);
	layer.append(svg);

	// State
	const path: Point[] = [];

	let visible = false;
	let raf = 0;
	let lastFrame = 0;
	let clickAt = -Infinity;

	let x = 0;
	let y = 0;

	// A modal dialog is rendered in the browser's top layer, above every
	// regular stacking context. Keep the cursor layer in that same top layer
	// so the custom cursor is not hidden behind the dialog.
	function syncLayer(target: EventTarget | null) {
		const dialog = target instanceof Element ? target.closest('dialog[open]') : null;
		const parent = dialog ?? document.body;

		if (layer.parentElement !== parent) {
			parent.append(layer);
		}
	}

	function eligible(event: PointerEvent) {
		return (
			motion.matches &&
			event.pointerType === 'mouse' &&
			isPointerInViewport(event) &&
			!(event.target instanceof Element && event.target.closest(NATIVE_TARGET)) &&
			!document.querySelector(ACTIVE_LENS)
		);
	}

	// Record actual pointer path.
	function recordPath(px: number, py: number, time: number) {
		const last = path[path.length - 1];

		if (last) {
			if (time < last.t) return;

			if (last.x === px && last.y === py) {
				return;
			}

			if (time === last.t) {
				last.x = px;
				last.y = py;
				return;
			}

			// Prevent interpolation across long stationary periods.
			if (time - last.t > 48) {
				path.push({
					x: last.x,
					y: last.y,
					t: time - 16
				});
			}
		}

		path.push({
			x: px,
			y: py,
			t: time
		});
	}

	// Sample historical pointer positions.
	function samplePath(time: number): Point {
		const first = path[0];
		const last = path[path.length - 1];

		if (time <= first.t) return first;
		if (time >= last.t) return last;

		for (let i = 1; i < path.length; i++) {
			const a = path[i - 1];
			const b = path[i];

			if (time <= b.t) {
				const duration = b.t - a.t;

				const progress = duration > 0 ? (time - a.t) / duration : 1;

				return {
					x: a.x + (b.x - a.x) * progress,
					y: a.y + (b.y - a.y) * progress,
					t: time
				};
			}
		}

		return last;
	}

	// Remove expired path samples.
	function prunePath(now: number) {
		const cutoff = now - MAX_DELAY;

		while (path.length > 2 && path[1].t <= cutoff) {
			path.shift();
		}
	}

	// Normalize event timestamp.
	function eventTime(event: PointerEvent, now: number) {
		let time = event.timeStamp;

		if (time > 1e12) {
			time -= performance.timeOrigin;
		}

		return Number.isFinite(time) && time > 0 ? Math.min(time, now) : now;
	}

	// Hide custom cursor and restore native cursor.
	function hide() {
		visible = false;

		root.classList.remove(ACTIVE_CLASS);

		cancelAnimationFrame(raf);

		raf = 0;
		lastFrame = 0;
		clickAt = -Infinity;

		path.length = 0;

		group.setAttribute('visibility', 'hidden');
	}

	// Render dots and update filter bounds.
	function paint(now: number) {
		const age = now - clickAt;

		const pulse =
			age >= 0 && age < PULSE_DURATION ? (1 - Math.exp(-age / 12)) * Math.exp(-age / 90) : 0;

		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;

		dots.forEach((dot) => {
			const radius = dot.radius * (1 + PULSE_SCALE * pulse);

			dot.node.setAttribute('cx', String(dot.x));
			dot.node.setAttribute('cy', String(dot.y));
			dot.node.setAttribute('r', String(radius));

			minX = Math.min(minX, dot.x - radius);
			minY = Math.min(minY, dot.y - radius);
			maxX = Math.max(maxX, dot.x + radius);
			maxY = Math.max(maxY, dot.y + radius);
		});

		filter.setAttribute('x', String(minX - FILTER_PAD));

		filter.setAttribute('y', String(minY - FILTER_PAD));

		filter.setAttribute('width', String(maxX - minX + FILTER_PAD * 2));

		filter.setAttribute('height', String(maxY - minY + FILTER_PAD * 2));
	}

	// Hybrid animation loop:
	// Path History + Exponential Smoothing
	function tick(now: number) {
		raf = 0;

		if (!visible || !path.length) return;

		const dt = Math.min(50, Math.max(1, now - lastFrame));

		lastFrame = now;

		let settling = false;

		dots.forEach((dot, i) => {
			// Follow the actual historical path.
			const point = i === 0 ? { x, y } : samplePath(now - dot.delayMs);

			const smoothing = dot.smoothingMs;

			// Keep the primary dot responsive.
			if (smoothing === 0) {
				dot.x = point.x;
				dot.y = point.y;
				return;
			}

			// Frame-rate-independent position correction.
			const alpha = 1 - Math.exp(-dt / smoothing);

			dot.x += (point.x - dot.x) * alpha;
			dot.y += (point.y - dot.y) * alpha;

			const distance = Math.hypot(point.x - dot.x, point.y - dot.y);

			if (distance > SNAP_THRESHOLD) {
				settling = true;
			} else {
				dot.x = point.x;
				dot.y = point.y;
			}
		});

		paint(now);
		prunePath(now);

		const latest = path[path.length - 1];

		const moving = now - latest.t < MAX_DELAY;

		const pulsing = now - clickAt < PULSE_DURATION;

		// Stop rendering when fully settled.
		if (moving || settling || pulsing) {
			raf = requestAnimationFrame(tick);
		}
	}

	// Restart animation only when needed.
	function wake() {
		if (raf) return;

		lastFrame = performance.now();
		raf = requestAnimationFrame(tick);
	}

	// Pointer movement
	function move(event: PointerEvent) {
		syncLayer(event.target);

		if (!eligible(event)) {
			hide();
			return;
		}

		const now = performance.now();

		x = event.clientX;
		y = event.clientY;

		if (!visible) {
			visible = true;

			path.length = 0;

			recordPath(x, y, now);

			// Spawn all dots at the current pointer.
			for (const dot of dots) {
				dot.x = x;
				dot.y = y;
			}

			paint(now);

			group.setAttribute('visibility', 'visible');

			root.classList.add(ACTIVE_CLASS);
		} else {
			// Preserve intermediate high-frequency pointer samples.
			const events = event.getCoalescedEvents?.() ?? [];

			for (const point of events) {
				recordPath(point.clientX, point.clientY, eventTime(point, now));
			}

			recordPath(x, y, eventTime(event, now));
		}

		wake();
	}

	// Click pulse
	function click(event: PointerEvent) {
		if (!eligible(event)) {
			hide();
			return;
		}

		if (event.button !== 0) return;

		move(event);

		clickAt = performance.now();

		wake();
	}

	// Handle changes beneath a stationary pointer.
	function refresh() {
		if (!visible) return;

		const target = document.elementFromPoint(x, y);

		if (
			!motion.matches ||
			document.hidden ||
			!document.hasFocus() ||
			!target ||
			target.closest(NATIVE_TARGET) ||
			document.querySelector(ACTIVE_LENS)
		) {
			hide();
		}
	}

	// Detect intro lens or native target state changes.
	const observer = new MutationObserver(refresh);

	observer.observe(root, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: [
			'class',
			'data-active',
			'data-native-cursor',
			'contenteditable',
			'role',
			'href',
			'id'
		]
	});

	window.addEventListener('pointermove', move, capture);
	window.addEventListener('pointerover', move, capture);
	window.addEventListener('pointerdown', click, capture);
	listenForPointerExit(hide, options);
	window.addEventListener('scroll', refresh, capture);
	motion.addEventListener('change', hide, options);

	return () => {
		observer.disconnect();
		controller.abort();
		hide();
		svg.remove();
	};
}
