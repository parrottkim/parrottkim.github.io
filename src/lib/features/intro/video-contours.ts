import { createGpuContours, type ContourCrop } from './contour-shader';

const MAX_FRAME_DIMENSION = 1920;
const MAX_GPU_CONTOUR_DIMENSION = 768;
const MAX_CPU_CONTOUR_DIMENSION = 512;
const FRAME_INTERVAL = 1000 / 30;
const CPU_CONTOUR_INTERVAL = 1000 / 15;
const CPU_SCROLL_SETTLE = 120;
const MAX_BLUR_DIMENSION = 320;
const BLUR_INTERVAL = 1000 / 24;
const BLUR_FILTER = 'blur(1.8px)';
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

function createCpuContours(video: HTMLVideoElement) {
	const canvas = document.createElement('canvas');
	const contours = canvas.getContext('2d');
	const source = document.createElement('canvas');
	const sampler = source.getContext('2d', { alpha: false, willReadFrequently: true });
	if (!contours || !sampler) return;

	let result: ImageData;
	let luminance: Uint8ClampedArray;
	let edgeStrength: Float32Array;
	let edgeDirection: Int16Array;
	let tint = '';
	let canTrace = true;
	return {
		canvas,
		setTint(color: string) {
			tint = color;
		},
		resize(width: number, height: number) {
			canvas.width = source.width = width;
			canvas.height = source.height = height;
			sampler.imageSmoothingQuality = 'high';
			result = contours.createImageData(width, height);
			luminance = new Uint8ClampedArray(width * height);
			edgeStrength = new Float32Array(luminance.length);
			edgeDirection = new Int16Array(luminance.length);
		},
		draw({ x, y, w, h }: ContourCrop) {
			if (!canTrace) return false;
			const { width, height } = result;
			if (x > 0 || y > 0 || x + w < 1 || y + h < 1) sampler.clearRect(0, 0, width, height);
			sampler.drawImage(video, x * width, y * height, w * width, h * height);
			let sampledFrame: ImageData;
			try {
				sampledFrame = sampler.getImageData(0, 0, width, height);
			} catch {
				canTrace = false;
				return false;
			}
			traceContours(sampledFrame, result, luminance, edgeStrength, edgeDirection);
			contours.putImageData(result, 0, 0);
			contours.globalCompositeOperation = 'source-in';
			contours.fillStyle = tint;
			contours.fillRect(0, 0, width, height);
			contours.globalCompositeOperation = 'source-over';
			return true;
		},
		destroy() {
			canvas.remove();
		}
	};
}

/** The handoff uses this low-resolution filtered image over the tunnel background. */
function createFullscreenFilter(video: HTMLVideoElement, fullscreen: HTMLElement) {
	const canvas = fullscreen.querySelector<HTMLCanvasElement>('.intro-fullscreen-filter');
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
	contourLayer: HTMLElement,
	lensLayer?: HTMLElement | null,
	fullscreenLayer?: HTMLElement | null,
	onFrame?: () => void
) {
	const image = imageCanvas.getContext('2d', { alpha: false });
	if (!image) return;
	const lensCanvas = lensLayer?.querySelector('canvas');
	const lens = lensCanvas?.getContext('2d', { alpha: false });
	let gpu: ReturnType<typeof createGpuContours>;
	try {
		gpu = createGpuContours(video);
	} catch (error) {
		console.warn('[Intro] GPU contour initialization failed', error);
	}
	const contours = gpu ?? createCpuContours(video);
	if (contours) {
		contourLayer.append(contours.canvas);
		contours.setTint(getComputedStyle(contourLayer).color);
	}
	const fullscreenFilter = fullscreenLayer
		? createFullscreenFilter(video, fullscreenLayer)
		: undefined;
	const pageStyle = imageCanvas.closest('main')?.style;

	let sized = false;
	let frame = 0;
	let lastDraw = -Infinity;
	let lastVideoTime = -1;
	let lastContourDraw = -Infinity;
	let lastScrollTime = -Infinity;
	let contourDirty = true;
	let lensVisible = false;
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
		const limit = gpu ? MAX_GPU_CONTOUR_DIMENSION : MAX_CPU_CONTOUR_DIMENSION;
		const contourScale = Math.min(1, limit / longestSide);
		const columns = Math.max(1, Math.round(width * contourScale));
		const rows = Math.max(1, Math.round(height * contourScale));
		if (
			sized &&
			imageCanvas.width === imageWidth &&
			imageCanvas.height === imageHeight &&
			(!contours || (contours.canvas.width === columns && contours.canvas.height === rows))
		)
			return;

		imageCanvas.width = imageWidth;
		imageCanvas.height = imageHeight;
		contours?.resize(columns, rows);
		sized = true;
		lastVideoTime = -1;
		contourDirty = true;
		contourLayer.removeAttribute('data-contours-ready');
	});
	resize.observe(contourLayer);

	const theme = new MutationObserver(() => {
		contours?.setTint(getComputedStyle(contourLayer).color);
		contourDirty = true;
	});
	theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

	function onScroll() {
		lastScrollTime = performance.now();
	}
	if (contours && !gpu) window.addEventListener('scroll', onScroll, { passive: true });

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
		fullscreenFilter?.draw(now);
		if (
			!sized ||
			video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
			video.videoWidth === 0 ||
			video.videoHeight === 0 ||
			now - lastDraw < FRAME_INTERVAL
		)
			return;

		const titleReveal = pageStyle?.getPropertyValue('--intro-title-reveal');
		const traceVisible = Number(titleReveal || 0) > 0;
		if (!traceVisible && contourLayer.hasAttribute('data-contours-ready')) {
			contourLayer.removeAttribute('data-contours-ready');
			contourDirty = true;
		}
		// Draw the first frame for the fullscreen handoff, then skip hidden title layers.
		if (lastVideoTime >= 0 && !lensVisible && titleReveal === '0') return;

		const { width, height } = imageCanvas;
		const crop = getCrop();
		const cropKey = [crop.x, crop.y, crop.w, crop.h].map((v) => Math.round(v * 10)).join(':');
		const videoTime = video.currentTime;
		const uncovered =
			crop.x > 0 || crop.y > 0 || crop.x + crop.w < width || crop.y + crop.h < height;
		if (videoTime !== lastVideoTime || cropKey !== lastCrop) {
			// Clear any overhang outside the video to avoid leaving stale pixels.
			if (uncovered) image.clearRect(0, 0, width, height);
			image.drawImage(video, crop.x, crop.y, crop.w, crop.h);
			lastDraw = now;
			lastVideoTime = videoTime;
			lastCrop = cropKey;
			contourDirty = true;
			onFrame?.();
			drawLens();
		}

		if (!contours || !contourDirty || !traceVisible) return;
		// Only the CPU fallback needs to stay out of the transition and scroll frames.
		if (
			!gpu &&
			(pageStyle?.getPropertyValue('--content-pointer-events') === 'none' ||
				now - lastScrollTime < CPU_SCROLL_SETTLE ||
				now - lastContourDraw < CPU_CONTOUR_INTERVAL)
		)
			return;

		if (
			!contours.draw({
				x: crop.x / width,
				y: crop.y / height,
				w: crop.w / width,
				h: crop.h / height
			})
		) {
			contourLayer.removeAttribute('data-contours-ready');
			return;
		}
		lastContourDraw = now;
		contourDirty = false;
		if (!contourLayer.hasAttribute('data-contours-ready'))
			contourLayer.setAttribute('data-contours-ready', gpu ? 'gpu' : 'cpu');
	};

	function stop() {
		cancelAnimationFrame(frame);
		frame = 0;
	}

	return {
		start() {
			if (!frame) {
				lastVideoTime = -1;
				fullscreenFilter?.reset();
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
			window.removeEventListener('scroll', onScroll);
			resize.disconnect();
			theme.disconnect();
			fullscreenFilter?.destroy();
			contourLayer.removeAttribute('data-contours-ready');
			contours?.destroy();
		}
	};
}
