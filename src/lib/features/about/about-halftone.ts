const columns = 192;
const rows = 108;
const cell = 8;
const revealRadius = cell * Math.SQRT1_2 + 0.5;
const circleGrowth = 0.78;

function sampleHalftone(image: HTMLImageElement, paper: string, ink: string) {
	const poster = document.createElement('canvas');
	poster.width = columns;
	poster.height = rows;

	const context = poster.getContext('2d');
	if (!context) return;

	context.drawImage(image, 0, 0, columns, rows);
	let pixels: Uint8ClampedArray;
	try {
		pixels = context.getImageData(0, 0, columns, rows).data;
	} catch (error) {
		// A custom image URL without CORS can still be displayed as an ordinary photo.
		if (error instanceof DOMException && error.name === 'SecurityError') return;
		throw error;
	}

	const delays = new Float32Array(columns * rows);
	let lastStart = 0;
	poster.width = columns * cell;
	poster.height = rows * cell;
	context.fillStyle = paper;
	context.fillRect(0, 0, poster.width, poster.height);
	context.fillStyle = ink;
	context.beginPath();

	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			const dot = row * columns + column;
			const index = dot * 4;
			const luma =
				(0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2]) / 255;

			const grain = Math.sin(column * 0.37 + row * 0.19) * Math.cos(row * 0.43 - column * 0.11);
			delays[dot] = (1 - luma) * 0.16 + (grain + 1) * 0.02;
			lastStart = Math.max(lastStart, delays[dot]);

			const radius = cell * 0.49 * Math.sqrt(Math.max(0, (0.9 - luma) / 0.9));
			if (radius === 0) continue;
			const x = (column + 0.5) * cell;
			const y = (row + 0.5) * cell;
			context.moveTo(x + radius, y);
			context.arc(x, y, radius, 0, Math.PI * 2);
		}
	}

	context.fill();
	return { poster, delays, duration: lastStart + circleGrowth };
}

type Halftone = NonNullable<ReturnType<typeof sampleHalftone>>;

function paintHalftone(
	canvas: HTMLCanvasElement,
	context: CanvasRenderingContext2D,
	pattern: Halftone,
	progress: number
) {
	context.clearRect(0, 0, canvas.width, canvas.height);
	if (progress === 1) return;

	const { poster, delays, duration } = pattern;
	context.drawImage(poster, 0, 0);
	if (progress === 0) return;

	// Cut growing holes in the print to reveal the aligned photo underneath.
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

export function mountAboutHalftone(image: HTMLImageElement, canvas: HTMLCanvasElement) {
	const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
	const controller = new AbortController();
	const { signal } = controller;
	const context = canvas.getContext('2d');
	let pattern: ReturnType<typeof sampleHalftone>;
	let progress = 0;
	let lastPainted: number | undefined;

	function draw() {
		if (!context || !pattern || lastPainted === progress) return;
		paintHalftone(canvas, context, pattern, progress);
		lastPainted = progress;
	}

	function prepare() {
		if (!context || !motion.matches || !image.complete || !image.naturalWidth) return;
		const theme = getComputedStyle(image);
		const paper = theme.getPropertyValue('--background').trim() || '#f7f7f3';
		const ink = theme.getPropertyValue('--foreground').trim() || '#252a26';
		pattern = sampleHalftone(image, paper, ink);
		canvas.width = columns * cell;
		canvas.height = rows * cell;
		lastPainted = undefined;
		draw();
	}

	const themeObserver = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(prepare);
	themeObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
	image.addEventListener('load', prepare, { signal });
	motion.addEventListener('change', prepare, { signal });
	prepare();

	return {
		render(next: number) {
			progress = Math.max(0, Math.min(1, next));
			draw();
		},
		destroy() {
			controller.abort();
			themeObserver?.disconnect();
		}
	};
}
