import {
	createHalftonePattern,
	getHalftoneGrid,
	paintHalftone
} from '#lib/features/about/about-halftone.ts';

export const handoffPrintEnd = 0.65;

export function createHandoffPrint(
	stage: HTMLElement,
	background: HTMLImageElement,
	portrait: HTMLImageElement,
	canvas: HTMLCanvasElement
) {
	const context = canvas.getContext('2d');
	let pattern: ReturnType<typeof createHalftonePattern>;
	let dirty = true;
	let progress = 0;

	function measure() {
		const frame = stage.getBoundingClientRect();
		const photo = background.getBoundingClientRect();
		if (!photo.width || !photo.height) return;

		// Extend About's photo grid into the margins to include the entire portrait.
		const { columns, rows } = getHalftoneGrid(photo.width, photo.height);
		const cellWidth = photo.width / columns;
		const cellHeight = photo.height / rows;
		const leftMargin = photo.left - frame.left;
		const topMargin = photo.top - frame.top;
		const x = leftMargin - Math.ceil(leftMargin / cellWidth) * cellWidth;
		const y = topMargin - Math.ceil(topMargin / cellHeight) * cellHeight;

		const sample = document.createElement('canvas');
		sample.width = Math.ceil((frame.width - x) / cellWidth);
		sample.height = Math.ceil((frame.height - y) / cellHeight);
		const grid = sample.getContext('2d');
		if (!grid) return;
		Object.assign(canvas.style, {
			left: x + 'px',
			top: y + 'px',
			width: sample.width * cellWidth + 'px',
			height: sample.height * cellHeight + 'px'
		});
		grid.scale(1 / cellWidth, 1 / cellHeight);
		for (const image of [background, portrait]) {
			if (!image.complete || !image.naturalWidth) continue;
			const rect = image.getBoundingClientRect();
			const dx = rect.left - frame.left - x;
			const dy = rect.top - frame.top - y;
			const scale = Math.max(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
			const w = image.naturalWidth * scale;
			const h = image.naturalHeight * scale;
			grid.save();
			grid.beginPath();
			grid.rect(dx, dy, rect.width, rect.height);
			grid.clip();
			grid.drawImage(image, dx + (rect.width - w) / 2, dy + (rect.height - h) / 2, w, h);
			grid.restore();
		}
		pattern = createHalftonePattern(sample, getComputedStyle(stage));
		canvas.width = sample.width;
		canvas.height = sample.height;
		dirty = false;
	}

	function render(value: number) {
		progress = value;
		if (!context || !progress) return;
		if (dirty) measure();
		if (!pattern) {
			canvas.style.backgroundColor = getComputedStyle(stage).getPropertyValue('--background');
			canvas.style.opacity = String(Math.min(1, progress / handoffPrintEnd));
			return;
		}
		canvas.style.removeProperty('background-color');
		canvas.style.removeProperty('opacity');
		// Rewind the photo apertures, then rewind the original dot entry.
		const photoEnd = 0.38;
		const photo = Math.max(0, 1 - progress / photoEnd);
		const dots = Math.min(
			1,
			Math.max(0, (handoffPrintEnd - progress) / (handoffPrintEnd - photoEnd))
		);
		paintHalftone(canvas, context, pattern, photo, dots);
	}

	function invalidate() {
		dirty = true;
		render(progress);
	}

	const resize = new ResizeObserver(invalidate);
	resize.observe(stage);
	resize.observe(background);
	const theme = new MutationObserver(invalidate);
	theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
	background.addEventListener('load', invalidate);
	portrait.addEventListener('load', invalidate);
	return {
		render,
		destroy() {
			resize.disconnect();
			theme.disconnect();
			background.removeEventListener('load', invalidate);
			portrait.removeEventListener('load', invalidate);
		}
	};
}
