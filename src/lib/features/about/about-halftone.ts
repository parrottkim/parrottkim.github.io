const rows = 108;
const cell = 8;
const revealRadius = cell * Math.SQRT1_2 + 0.5;
const circleGrowth = 0.78;
const entryGrowth = 0.25;

/* Grid */

export function getHalftoneGrid(width: number, height: number) {
	return {
		columns: Math.max(1, Math.round(rows * (width / height))),
		rows
	};
}

/* Sampling */

function sampleHalftone(image: HTMLImageElement, width: number, height: number) {
	const { columns, rows } = getHalftoneGrid(width, height);

	const poster = document.createElement('canvas');
	poster.width = columns;
	poster.height = rows;

	const context = poster.getContext('2d');
	if (!context) return;

	// Match the background image's object-fit: cover.
	const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);

	const sw = width / scale;
	const sh = height / scale;
	const sx = (image.naturalWidth - sw) / 2;
	const sy = (image.naturalHeight - sh) / 2;

	context.drawImage(image, sx, sy, sw, sh, 0, 0, columns, rows);

	return createHalftonePattern(poster, getComputedStyle(image));
}

// Each sampled pixel becomes one cell in the printed image.
export function createHalftonePattern(poster: HTMLCanvasElement, style: CSSStyleDeclaration) {
	const { width: columns, height: rows } = poster;
	const context = poster.getContext('2d');
	if (!context) return;

	let pixels: Uint8ClampedArray;

	try {
		pixels = context.getImageData(0, 0, columns, rows).data;
	} catch (error) {
		if (error instanceof DOMException && error.name === 'SecurityError') return;

		throw error;
	}

	const count = columns * rows;
	const delays = new Float32Array(count);
	const entryDelays = new Float32Array(count);
	const radii = new Float32Array(count);

	let lastStart = 0;

	poster.width = columns * cell;
	poster.height = rows * cell;

	const paperColor = style.getPropertyValue('--background').trim();
	const inkColor = style.getPropertyValue('--foreground').trim();

	context.fillStyle = paperColor;
	context.fillRect(0, 0, poster.width, poster.height);

	context.fillStyle = inkColor;
	context.beginPath();

	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			const dot = row * columns + column;
			const index = dot * 4;

			const luma =
				(0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2]) / 255;

			const grain = Math.sin(column * 0.37 + row * 0.19) * Math.cos(row * 0.43 - column * 0.11);

			// Photograph reveal
			delays[dot] = (1 - luma) * 0.16 + (grain + 1) * 0.02;

			lastStart = Math.max(lastStart, delays[dot]);

			// Halftone entry
			entryDelays[dot] =
				(column / Math.max(1, columns - 1)) * 0.48 +
				(row / Math.max(1, rows - 1)) * 0.2 +
				((grain + 1) / 2) * 0.07;

			const ink = Math.max(0, (0.9 - luma) / 0.9);
			const radius = cell * 0.49 * Math.sqrt(ink) * (pixels[index + 3] / 255);

			radii[dot] = radius;

			if (radius === 0) continue;

			const x = (column + 0.5) * cell;
			const y = (row + 0.5) * cell;

			context.moveTo(x + radius, y);
			context.arc(x, y, radius, 0, Math.PI * 2);
		}
	}

	context.fill();

	return {
		poster,
		columns,
		rows,
		delays,
		entryDelays,
		radii,
		paperColor,
		inkColor,
		duration: lastStart + circleGrowth
	};
}

type Halftone = NonNullable<ReturnType<typeof sampleHalftone>>;

/* Halftone Entry */

function paintHalftoneEntry(
	canvas: HTMLCanvasElement,
	context: CanvasRenderingContext2D,
	pattern: Halftone,
	progress: number
) {
	const { columns, rows, radii, entryDelays, paperColor, inkColor } = pattern;

	context.fillStyle = paperColor;
	context.fillRect(0, 0, canvas.width, canvas.height);

	context.fillStyle = inkColor;
	context.beginPath();

	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			const dot = row * columns + column;

			const growth = Math.min(1, Math.max(0, (progress - entryDelays[dot]) / entryGrowth));

			if (growth === 0) continue;

			const eased = growth * growth * (3 - 2 * growth);
			const radius = radii[dot] * eased;

			if (radius === 0) continue;

			const x = (column + 0.5) * cell;
			const y = (row + 0.5) * cell;

			context.moveTo(x + radius, y);
			context.arc(x, y, radius, 0, Math.PI * 2);
		}
	}

	context.fill();
}

/* Photograph Reveal */

export function paintHalftone(
	canvas: HTMLCanvasElement,
	context: CanvasRenderingContext2D,
	pattern: Halftone,
	progress: number,
	entryProgress: number
) {
	context.globalCompositeOperation = 'source-over';
	context.clearRect(0, 0, canvas.width, canvas.height);

	if (entryProgress < 1) {
		paintHalftoneEntry(canvas, context, pattern, entryProgress);
		return;
	}

	if (progress >= 1) return;

	const { poster, columns, rows, delays, duration } = pattern;

	context.drawImage(poster, 0, 0);

	if (progress <= 0) return;

	context.globalCompositeOperation = 'destination-out';
	context.beginPath();

	const time = progress * duration;

	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			const dot = row * columns + column;

			const growth = Math.min(1, (time - delays[dot]) / circleGrowth);

			if (growth <= 0) continue;

			const radius = revealRadius * growth;
			const x = (column + 0.5) * cell;
			const y = (row + 0.5) * cell;

			context.moveTo(x + radius, y);
			context.arc(x, y, radius, 0, Math.PI * 2);
		}
	}

	context.fill();
	context.globalCompositeOperation = 'source-over';
}

/* Lifecycle */

export function mountAboutHalftone(image: HTMLImageElement, canvas: HTMLCanvasElement) {
	const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');

	const controller = new AbortController();
	const { signal } = controller;
	const context = canvas.getContext('2d');

	let pattern: Halftone | undefined;

	let progress = 0;
	let entryProgress = 0;

	let lastPainted: number | undefined;
	let lastEntryPainted: number | undefined;

	function draw() {
		if (!context || !pattern || !motion.matches) return;

		if (lastPainted === progress && lastEntryPainted === entryProgress) return;

		paintHalftone(canvas, context, pattern, progress, entryProgress);

		lastPainted = progress;
		lastEntryPainted = entryProgress;
	}

	function prepare() {
		if (
			!context ||
			!motion.matches ||
			!image.complete ||
			!image.naturalWidth ||
			!image.naturalHeight
		)
			return;

		const width = image.clientWidth;
		const height = image.clientHeight;

		if (width <= 0 || height <= 0) return;

		pattern = sampleHalftone(image, width, height);

		if (!pattern) {
			context.clearRect(0, 0, canvas.width, canvas.height);
			return;
		}

		canvas.width = pattern.poster.width;
		canvas.height = pattern.poster.height;

		lastPainted = undefined;
		lastEntryPainted = undefined;

		draw();
	}

	const observer = new ResizeObserver(prepare);
	const themeObserver = new MutationObserver(prepare);

	observer.observe(image);
	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-theme']
	});

	image.addEventListener('load', prepare, { signal });
	motion.addEventListener('change', prepare, { signal });

	prepare();

	return {
		render(next: number, entry = 1) {
			progress = next;
			entryProgress = entry;

			draw();
		},

		destroy() {
			observer.disconnect();
			themeObserver.disconnect();
			controller.abort();
		}
	};
}
