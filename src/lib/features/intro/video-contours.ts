const MAX_FRAME_DIMENSION = 1920;
const MAX_CONTOUR_DIMENSION = 768;
const FRAME_INTERVAL = 1000 / 30;
const MAX_BLUR_DIMENSION = 320;
const BLUR_INTERVAL = 1000 / 24;
const BLUR_FILTER = 'blur(1.2px) saturate(0.85)';
const MIN_EDGE_CONTRAST = 30;
const FULL_EDGE_CONTRAST = 76;
const MIN_EDGE_STRENGTH = (MIN_EDGE_CONTRAST * 4) ** 2;

function traceContours(
	source: ImageData,
	result: ImageData,
	luminance: Uint8ClampedArray,
	edgeStrength: Float32Array,
	edgeDirection: Int16Array
) {
	const { width, height, data } = source;
	for (let i = 0, pixel = 0; i < luminance.length; i++, pixel += 4) {
		luminance[i] = 0.2126 * data[pixel] + 0.7152 * data[pixel + 1] + 0.0722 * data[pixel + 2];
	}

	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const i = y * width + x;
			const top = i - width;
			const bottom = i + width;
			const descending = luminance[bottom + 1] - luminance[top - 1];
			const ascending = luminance[top + 1] - luminance[bottom - 1];
			const dx = descending + ascending + 2 * (luminance[i + 1] - luminance[i - 1]);
			const dy = descending - ascending + 2 * (luminance[bottom] - luminance[top]);
			const horizontal = Math.abs(dx);
			const vertical = Math.abs(dy);
			const strength = dx * dx + dy * dy;
			edgeStrength[i] = strength;
			if (strength <= MIN_EDGE_STRENGTH) continue;

			let direction = dx * dy > 0 ? width + 1 : width - 1;
			if (vertical <= horizontal * 0.414) direction = 1;
			else if (horizontal <= vertical * 0.414) direction = width;
			edgeDirection[i] = direction;
		}
	}

	const output = result.data;
	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const i = y * width + x;
			const strength = edgeStrength[i];
			const alphaIndex = i * 4 + 3;
			const direction = edgeDirection[i];
			// Keep the strongest sample across each contour to avoid thick, doubled edges.
			if (
				strength <= MIN_EDGE_STRENGTH ||
				strength < edgeStrength[i - direction] ||
				strength <= edgeStrength[i + direction]
			) {
				output[alphaIndex] = 0;
				continue;
			}

			const contrast = Math.sqrt(strength) / 4;
			const opacity = (contrast - MIN_EDGE_CONTRAST) / (FULL_EDGE_CONTRAST - MIN_EDGE_CONTRAST);
			output[alphaIndex] = Math.min(1, opacity) * 255;
		}
	}
}

/** A low-resolution, spatially masked blur pass. No second video decoder or backdrop read. */
function createPeripheralBlur(video: HTMLVideoElement, fullscreen: HTMLElement) {
	const canvas = fullscreen.querySelector<HTMLCanvasElement>('.intro-fullscreen-blur');
	const context = canvas?.getContext('2d');
	if (!canvas || !context) return;

	// Safari versions without Canvas2D filters can still approximate defocus by
	// downsampling the cover crop further and smoothly enlarging it.
	const fallback = document.createElement('canvas');
	const fallbackContext = fallback.getContext('2d');
	const page = fullscreen.closest('main');
	let ready = false;
	let primed = false;
	let wasVisible = false;
	let lastVideoTime = -1;
	let nextDraw = 0;

	const resize = new ResizeObserver(
		([
			{
				contentRect: { width, height }
			}
		]) => {
			if (!width || !height) return;
			const scale = Math.min(1, MAX_BLUR_DIMENSION / Math.max(width, height));
			const w = Math.max(1, Math.round(width * scale));
			const h = Math.max(1, Math.round(height * scale));
			if (ready && canvas.width === w && canvas.height === h) return;
			canvas.width = w;
			canvas.height = h;
			fallback.width = Math.max(1, Math.round(w / 2));
			fallback.height = Math.max(1, Math.round(h / 2));
			if (fallbackContext) fallbackContext.imageSmoothingQuality = 'high';
			context.imageSmoothingQuality = 'high';
			ready = true;
			primed = false;
			lastVideoTime = -1;
			nextDraw = 0;
		}
	);
	resize.observe(fullscreen);

	function drawCover(ctx: CanvasRenderingContext2D, width: number, height: number) {
		const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
		const w = video.videoWidth * scale;
		const h = video.videoHeight * scale;
		ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
	}

	return {
		draw(now: number) {
			if (
				!ready ||
				video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
				!video.videoWidth ||
				!video.videoHeight
			)
				return;

			// Hero writes this inherited variable on main on every timeline update.
			// Prime one frame before the handoff; after that, skip the hidden layer.
			const reveal = page?.style.getPropertyValue('--intro-fullscreen-reveal');
			const visible = reveal ? Number(reveal) > 0 : false;
			const justShown = visible && !wasVisible;
			wasVisible = visible;
			if (!visible && primed) return;
			if (!justShown && primed && now < nextDraw) return;
			if (!justShown && primed && video.currentTime === lastVideoTime) return;

			const { width, height } = canvas;
			context.clearRect(0, 0, width, height);
			if (typeof context.filter === 'string') {
				context.filter = BLUR_FILTER;
			}
			if (typeof context.filter === 'string' && context.filter !== 'none') {
				// The filter runs at 320px or less, not on the display-sized layer.
				drawCover(context, width, height);
				context.filter = 'none';
			} else if (fallbackContext) {
				drawCover(fallbackContext, fallback.width, fallback.height);
				context.drawImage(fallback, 0, 0, width, height);
			} else {
				drawCover(context, width, height);
			}

			lastVideoTime = video.currentTime;
			// Maintain a 24fps target without rounding each interval to rAF ticks.
			nextDraw =
				!primed || justShown || now - nextDraw > BLUR_INTERVAL
					? now + BLUR_INTERVAL
					: nextDraw + BLUR_INTERVAL;
			primed = true;
		},
		reset() {
			primed = false;
			wasVisible = false;
			nextDraw = 0;
			lastVideoTime = -1;
		},
		destroy() {
			resize.disconnect();
			context.clearRect(0, 0, canvas.width, canvas.height);
		}
	};
}

export function createIntroVideoRenderer(
	video: HTMLVideoElement,
	imageCanvas: HTMLCanvasElement,
	contourCanvas: HTMLCanvasElement,
	lensLayer?: HTMLElement | null,
	fullscreenLayer?: HTMLElement | null,
	onFrame?: () => void
) {
	const image = imageCanvas.getContext('2d', { alpha: false });
	const contours = contourCanvas.getContext('2d');
	const lensCanvas = lensLayer?.querySelector('canvas');
	const lens = lensCanvas?.getContext('2d', { alpha: false });
	const source = document.createElement('canvas');
	const sampler = source.getContext('2d', { willReadFrequently: true });
	if (!image || !contours || !sampler) return;
	const peripheral = fullscreenLayer ? createPeripheralBlur(video, fullscreenLayer) : undefined;

	let result: ImageData | undefined;
	let luminance = new Uint8ClampedArray(0);
	let edgeStrength = new Float32Array(0);
	let edgeDirection = new Int16Array(0);
	let frame = 0;
	let lastDraw = -Infinity;
	let lastVideoTime = -1;
	let canTrace = true;
	let lensVisible = false;
	let tint = getComputedStyle(contourCanvas).color;
	let lastCrop = '';

	function drawLens() {
		if (!lensVisible || !lens || !lensCanvas || lastVideoTime < 0) return;
		if (lensCanvas.width !== imageCanvas.width || lensCanvas.height !== imageCanvas.height) {
			lensCanvas.width = imageCanvas.width;
			lensCanvas.height = imageCanvas.height;
		}
		lens.drawImage(imageCanvas, 0, 0);
		lensLayer?.toggleAttribute('data-active', true);
	}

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
		edgeStrength = new Float32Array(luminance.length);
		edgeDirection = new Int16Array(luminance.length);
		lastVideoTime = -1;
	});
	resize.observe(contourCanvas);

	const theme = new MutationObserver(() => {
		tint = getComputedStyle(contourCanvas).color;
		lastVideoTime = -1;
	});
	theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

	function getCrop() {
		const { width, height } = imageCanvas;
		const full = fullscreenLayer?.getBoundingClientRect();
		const box = imageCanvas.getBoundingClientRect();
		if (full && full.width > 0 && full.height > 0 && box.width > 0 && box.height > 0) {
			// Map the fullscreen object's centered cover crop into the transformed title canvas.
			// The full video and glyphs therefore show the same points in the same screen positions.
			const scale = Math.max(full.width / video.videoWidth, full.height / video.videoHeight);
			const drawWidth = video.videoWidth * scale;
			const drawHeight = video.videoHeight * scale;
			const sx = width / box.width;
			const sy = height / box.height;
			return {
				x: (full.left + (full.width - drawWidth) / 2 - box.left) * sx,
				y: (full.top + (full.height - drawHeight) / 2 - box.top) * sy,
				w: drawWidth * sx,
				h: drawHeight * sy
			};
		}
		// Retain the old local cover behavior for other callers or an unmeasurable layer.
		const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
		const w = video.videoWidth * scale;
		const h = video.videoHeight * scale;
		return { x: (width - w) / 2, y: (height - h) / 2, w, h };
	}

	const draw = (now: number) => {
		frame = requestAnimationFrame(draw);
		peripheral?.draw(now);
		if (
			!result ||
			video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
			video.videoWidth === 0 ||
			video.videoHeight === 0 ||
			now - lastDraw < FRAME_INTERVAL
		)
			return;

		const { width, height } = imageCanvas;
		const crop = getCrop();
		const cropKey = [crop.x, crop.y, crop.w, crop.h].map((v) => Math.round(v * 10)).join(':');
		if (video.currentTime === lastVideoTime && cropKey === lastCrop) return;

		// If overhang extends past the video, clear uncovered pixels rather than leaving stale frames.
		if (crop.x > 0 || crop.y > 0 || crop.x + crop.w < width || crop.y + crop.h < height) {
			image.clearRect(0, 0, width, height);
		}
		image.drawImage(video, crop.x, crop.y, crop.w, crop.h);
		lastDraw = now;
		lastVideoTime = video.currentTime;
		lastCrop = cropKey;
		onFrame?.();
		drawLens();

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
		traceContours(sampledFrame, result, luminance, edgeStrength, edgeDirection);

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
			if (!frame) {
				lastVideoTime = -1;
				peripheral?.reset();
				frame = requestAnimationFrame(draw);
			}
		},
		setLensVisible(visible: boolean) {
			if (lensVisible === visible) return;
			lensVisible = visible;
			if (visible) drawLens();
			else lensLayer?.removeAttribute('data-active');
		},
		stop,
		destroy() {
			stop();
			resize.disconnect();
			theme.disconnect();
			peripheral?.destroy();
			contours.clearRect(0, 0, contourCanvas.width, contourCanvas.height);
		}
	};
}
