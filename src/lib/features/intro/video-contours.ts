const MAX_FRAME_DIMENSION = 1920;
const MAX_CONTOUR_DIMENSION = 480;
const FRAME_INTERVAL = 1000 / 30;
const CONTOUR_STEP = 32;

function traceContours(source: ImageData, result: ImageData, luminance: Uint8ClampedArray) {
	const { width, height, data } = source;
	for (let i = 0, pixel = 0; i < luminance.length; i++, pixel += 4) {
		luminance[i] = 0.2126 * data[pixel] + 0.7152 * data[pixel + 1] + 0.0722 * data[pixel + 2];
	}

	const output = result.data;
	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const i = y * width + x;
			const value = luminance[i];
			const left = luminance[i - 1];
			const right = luminance[i + 1];
			const top = luminance[i - width];
			const bottom = luminance[i + width];
			const range =
				Math.max(value, left, right, top, bottom) - Math.min(value, left, right, top, bottom);
			const alphaIndex = i * 4 + 3;
			if (range < 6) {
				output[alphaIndex] = 0;
				continue;
			}

			const level = Math.round(value / CONTOUR_STEP) * CONTOUR_STEP;
			const band = Math.max(2, Math.min(9, range * 0.35));
			const contour = Math.max(0, 1 - Math.abs(value - level) / band);
			const silhouette = Math.min(1, Math.max(0, (range - 24) / 48)) * 0.62;
			output[alphaIndex] = Math.max(contour, silhouette) * 225;
		}
	}
}

export function createIntroVideoRenderer(
	video: HTMLVideoElement,
	imageCanvas: HTMLCanvasElement,
	contourCanvas: HTMLCanvasElement
) {
	const image = imageCanvas.getContext('2d', { alpha: false });
	const contours = contourCanvas.getContext('2d');
	const source = document.createElement('canvas');
	const sampler = source.getContext('2d', { willReadFrequently: true });
	if (!image || !contours || !sampler) return;

	let result: ImageData | undefined;
	let luminance = new Uint8ClampedArray(0);
	let frame = 0;
	let lastDraw = -Infinity;
	let lastVideoTime = -1;
	let canTrace = true;
	let tint = getComputedStyle(contourCanvas).color;

	const resize = new ResizeObserver(([{ contentRect }]) => {
		const { width, height } = contentRect;
		if (!width || !height) return;
		const longestSide = Math.max(width, height);
		const imageScale = Math.min(window.devicePixelRatio || 1, MAX_FRAME_DIMENSION / longestSide);
		const imageWidth = Math.max(1, Math.round(width * imageScale));
		const imageHeight = Math.max(1, Math.round(height * imageScale));
		if (result && imageCanvas.width === imageWidth && imageCanvas.height === imageHeight) return;

		imageCanvas.width = imageWidth;
		imageCanvas.height = imageHeight;
		const contourScale = Math.min(1, MAX_CONTOUR_DIMENSION / longestSide);
		const columns = Math.max(1, Math.round(width * contourScale));
		const rows = Math.max(1, Math.round(height * contourScale));
		contourCanvas.width = source.width = columns;
		contourCanvas.height = source.height = rows;
		sampler.imageSmoothingQuality = 'high';
		result = contours.createImageData(columns, rows);
		luminance = new Uint8ClampedArray(columns * rows);
		lastVideoTime = -1;
	});
	resize.observe(contourCanvas);

	const theme = new MutationObserver(() => {
		tint = getComputedStyle(contourCanvas).color;
		lastVideoTime = -1;
	});
	theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

	const draw = (now: number) => {
		frame = requestAnimationFrame(draw);
		if (
			!result ||
			video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
			video.videoWidth === 0 ||
			video.videoHeight === 0 ||
			now - lastDraw < FRAME_INTERVAL ||
			video.currentTime === lastVideoTime
		)
			return;

		const { width, height } = imageCanvas;
		// Use one cover crop for both the image inside the type and the contours outside it.
		const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
		const drawWidth = video.videoWidth * scale;
		const drawHeight = video.videoHeight * scale;
		image.drawImage(
			video,
			(width - drawWidth) / 2,
			(height - drawHeight) / 2,
			drawWidth,
			drawHeight
		);
		lastDraw = now;
		lastVideoTime = video.currentTime;

		if (!canTrace) return;
		const { width: columns, height: rows } = result;
		sampler.drawImage(imageCanvas, 0, 0, columns, rows);
		let sampledFrame: ImageData;
		try {
			sampledFrame = sampler.getImageData(0, 0, columns, rows);
		} catch {
			canTrace = false;
			contours.clearRect(0, 0, columns, rows);
			return;
		}
		traceContours(sampledFrame, result, luminance);

		contours.putImageData(result, 0, 0);
		contours.globalCompositeOperation = 'source-in';
		contours.fillStyle = tint;
		contours.fillRect(0, 0, columns, rows);
		contours.globalCompositeOperation = 'source-over';
	};

	function stop() {
		cancelAnimationFrame(frame);
		frame = 0;
	}

	return {
		start() {
			if (!frame) frame = requestAnimationFrame(draw);
		},
		stop,
		destroy() {
			stop();
			resize.disconnect();
			theme.disconnect();
			contours.clearRect(0, 0, contourCanvas.width, contourCanvas.height);
		}
	};
}
