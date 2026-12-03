<script lang="ts">
	import { onMount } from 'svelte';
	import { createStarCursorImages } from './cursor-images';
	import { isPointerInViewport, listenForPointerExit } from './viewport';

	const GLOW_START_SPEED = 0.24;
	const GLOW_FULL_SPEED = 1.55;
	const BURST_DURATION = 420;
	const NATIVE_CURSOR_TARGET =
		'a[href], button, input, textarea, select, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], #initial-loader';
	const ACTIVE_LENS_TARGET = '.intro.video-playing .intro-title-lens[data-active]';

	type PointerSample = { x: number; y: number; time: number };
	type Burst = { x: number; y: number; start: number; frame: number; imageIndex: number };

	let glowAnchor: HTMLSpanElement;
	let glow: HTMLSpanElement;

	onMount(() => {
		const root = document.documentElement;
		const body = document.body;
		const motion = window.matchMedia(
			'(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)'
		);
		const listeners = new AbortController();
		const options = { passive: true, signal: listeners.signal };
		let visible = false;
		let lastSample: PointerSample | undefined;
		let glowStrength = 0;
		let targetGlow = 0;
		let lastFrameTime = 0;
		let frame = 0;
		let activeBurst: Burst | undefined;
		let cursorImages: ReturnType<typeof createStarCursorImages> = { idle: 'auto', burst: [] };

		function setCursor(image: string) {
			body.style.setProperty('--star-native-cursor', image);
		}

		function stopBurst() {
			if (!activeBurst) return;
			cancelAnimationFrame(activeBurst.frame);
			activeBurst = undefined;
			setCursor(cursorImages.idle);
		}

		function updateCursorImage() {
			stopBurst();
			if (!motion.matches) return;
			const color = getComputedStyle(root).getPropertyValue('--hero-tunnel-star-1').trim();
			cursorImages = createStarCursorImages(color);
			setCursor(cursorImages.idle);
		}

		updateCursorImage();
		const theme = new MutationObserver(updateCursorImage);
		theme.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

		function draw(now: number) {
			frame = 0;
			if (!lastSample) return;

			const elapsed = Math.max(0, now - lastFrameTime);
			lastFrameTime = now;
			const idle = Math.max(0, now - lastSample.time - 24);
			const desiredGlow = targetGlow * Math.exp(-idle / 65);
			glowStrength += (desiredGlow - glowStrength) * (1 - Math.exp(-elapsed / 24));
			if (glowStrength < 0.015 && desiredGlow < 0.015) {
				glowStrength = 0;
				glow.style.opacity = '0';
				return;
			}

			glow.style.transform = `scale(${0.65 + glowStrength * 0.35})`;
			glow.style.opacity = String(glowStrength * 0.6);
			frame = requestAnimationFrame(draw);
		}

		function resetGlow() {
			cancelAnimationFrame(frame);
			frame = 0;
			lastSample = undefined;
			glowStrength = 0;
			targetGlow = 0;
			glow.style.opacity = '0';
		}

		function hide() {
			if (!visible) return;
			visible = false;
			body.removeAttribute('data-star-pointer');
			stopBurst();
			resetGlow();
		}

		function positionGlow(x: number, y: number) {
			glowAnchor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
		}

		function move(event: PointerEvent) {
			if (
				!motion.matches ||
				event.pointerType !== 'mouse' ||
				!isPointerInViewport(event) ||
				(event.target instanceof Element && event.target.closest(NATIVE_CURSOR_TARGET))
			) {
				hide();
				return;
			}

			const { clientX: x, clientY: y } = event;
			if (activeBurst) {
				if (Math.hypot(x - activeBurst.x, y - activeBurst.y) <= 5) return;
				stopBurst();
			}
			const time = performance.now();
			const previous = lastSample;
			if (previous?.x === x && previous.y === y) return;
			lastSample = { x, y, time };
			positionGlow(x, y);
			if (!visible) {
				visible = true;
				body.setAttribute('data-star-pointer', '');
			}
			if (!previous) return;

			const dx = x - previous.x;
			const dy = y - previous.y;
			const distance = Math.hypot(dx, dy);
			const speed = distance / Math.max(8, Math.min(time - previous.time, 32));
			targetGlow = Math.max(
				0,
				Math.min(1, (speed - GLOW_START_SPEED) / (GLOW_FULL_SPEED - GLOW_START_SPEED))
			);
			if (!frame && targetGlow >= 0.015) {
				lastFrameTime = time;
				frame = requestAnimationFrame(draw);
			}
		}

		function drawBurst(now: number) {
			if (!activeBurst) return;
			const elapsed = Math.max(0, now - activeBurst.start);
			if (elapsed >= BURST_DURATION) {
				stopBurst();
				return;
			}
			const index = Math.floor((elapsed / BURST_DURATION) * cursorImages.burst.length);
			if (index !== activeBurst.imageIndex) {
				activeBurst.imageIndex = index;
				setCursor(cursorImages.burst[index]);
			}
			activeBurst.frame = requestAnimationFrame(drawBurst);
		}

		function burst(event: PointerEvent) {
			if (
				!visible ||
				!cursorImages.burst.length ||
				!motion.matches ||
				event.pointerType !== 'mouse' ||
				event.button !== 0 ||
				!isPointerInViewport(event) ||
				(event.target instanceof Element && event.target.closest(NATIVE_CURSOR_TARGET)) ||
				document.querySelector(ACTIVE_LENS_TARGET)
			)
				return;

			stopBurst();
			resetGlow();
			setCursor(cursorImages.burst[0]);
			activeBurst = {
				x: event.clientX,
				y: event.clientY,
				start: performance.now(),
				frame: requestAnimationFrame(drawBurst),
				imageIndex: 0
			};
		}

		window.addEventListener('pointerover', move, options);
		window.addEventListener('pointermove', move, options);
		window.addEventListener('pointerdown', burst, options);
		listenForPointerExit(hide, options);
		motion.addEventListener(
			'change',
			() => {
				hide();
				updateCursorImage();
			},
			options
		);

		return () => {
			listeners.abort();
			theme.disconnect();
			hide();
			body.style.removeProperty('--star-native-cursor');
		};
	});
</script>

<div class="star-effects" aria-hidden="true">
	<span class="star-glow-anchor" bind:this={glowAnchor}>
		<span class="star-glow" bind:this={glow}></span>
	</span>
</div>

<style>
	/* Keep the cursor rule inside the hovered document and let the UA own its image. */
	:global(body[data-star-pointer]:hover) {
		cursor: var(--star-native-cursor, auto);
	}

	.star-effects {
		position: fixed;
		inset: 0;
		z-index: 1000;
		overflow: hidden;
		pointer-events: none;
	}

	.star-glow-anchor {
		position: absolute;
		inset: -8px auto auto -8px;
		width: 16px;
		height: 16px;
		visibility: hidden;
	}

	.star-glow {
		position: absolute;
		inset: -7px;
		opacity: 0;
		background: radial-gradient(
			circle closest-side,
			color-mix(in srgb, var(--hero-tunnel-star-4) 72%, transparent),
			transparent
		);
	}

	:global(body[data-star-pointer]:hover) .star-glow-anchor {
		visibility: visible;
	}

	:global(html:has(.intro.video-playing .intro-title-lens[data-active])) .star-effects {
		opacity: 0;
	}
</style>
