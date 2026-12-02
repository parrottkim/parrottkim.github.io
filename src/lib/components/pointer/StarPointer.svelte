<script lang="ts">
	import { onMount } from 'svelte';

	const GLOW_START_SPEED = 0.24;
	const GLOW_FULL_SPEED = 1.55;
	const fragmentAngles = Array.from({ length: 8 }, (_, index) => `${index * 45}deg`);
	const NATIVE_CURSOR_TARGET =
		'a[href], button, input, textarea, select, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], #initial-loader';
	const ACTIVE_LENS_TARGET = '.intro.video-playing .intro-title-lens[data-active]';

	type PointerSample = { x: number; y: number; time: number };
	type Burst = { id: number; x: number; y: number };

	let cursor: HTMLSpanElement;
	let glow: HTMLSpanElement;
	let bursts = $state<Burst[]>([]);
	let pointerBurst: Burst | null = null;

	function showPointer() {
		pointerBurst = null;
		document.documentElement.setAttribute('data-star-pointer', 'active');
	}

	function finishBurst(id: number) {
		bursts = bursts.filter((burst) => burst.id !== id);
		if (pointerBurst?.id === id) showPointer();
	}

	onMount(() => {
		const root = document.documentElement;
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
		let nextBurst = 0;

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
			pointerBurst = null;
			root.removeAttribute('data-star-pointer');
			resetGlow();
		}

		function positionCursor(x: number, y: number) {
			cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
		}

		function move(event: PointerEvent) {
			if (
				!motion.matches ||
				event.pointerType !== 'mouse' ||
				(event.target instanceof Element && event.target.closest(NATIVE_CURSOR_TARGET))
			) {
				hide();
				return;
			}

			const { clientX: x, clientY: y } = event;
			if (pointerBurst) {
				if (Math.hypot(x - pointerBurst.x, y - pointerBurst.y) <= 5) return;
				showPointer();
			}
			const time = performance.now();
			const previous = lastSample;
			if (previous?.x === x && previous.y === y) return;
			lastSample = { x, y, time };
			positionCursor(x, y);
			if (!visible) {
				visible = true;
				showPointer();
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

		function burst(event: PointerEvent) {
			if (document.querySelector(ACTIVE_LENS_TARGET)) return;
			if (!motion.matches || event.pointerType !== 'mouse' || event.button !== 0) return;
			if (event.target instanceof Element && event.target.closest('#initial-loader')) return;
			const { clientX: x, clientY: y } = event;
			const effect = { id: nextBurst++, x, y };
			bursts.push(effect);
			if (visible) {
				pointerBurst = effect;
				root.setAttribute('data-star-pointer', 'burst');
				positionCursor(x, y);
				resetGlow();
				lastSample = { x, y, time: performance.now() };
			}
		}

		window.addEventListener('pointerover', move, options);
		window.addEventListener('pointermove', move, options);
		window.addEventListener('pointerdown', burst, options);
		window.addEventListener('pointercancel', hide, options);
		window.addEventListener('blur', hide, options);
		root.addEventListener('pointerleave', hide, options);
		document.addEventListener('visibilitychange', hide, options);
		motion.addEventListener(
			'change',
			() => {
				hide();
				bursts = [];
			},
			options
		);

		return () => {
			listeners.abort();
			hide();
		};
	});
</script>

<div class="star-effects" aria-hidden="true">
	<span class="star-cursor" bind:this={cursor}>
		<span class="star-glow" bind:this={glow}></span>
	</span>

	{#each bursts as burst (burst.id)}
		<div
			class="star-burst"
			style:left={`${burst.x}px`}
			style:top={`${burst.y}px`}
			onanimationend={(event) => {
				if (event.target === event.currentTarget) finishBurst(burst.id);
			}}
		>
			{#each fragmentAngles as angle (angle)}
				<span class="star-fragment" style:--fragment-angle={angle}></span>
			{/each}
		</div>
	{/each}
</div>

<style>
	:global(html[data-star-pointer]),
	:global(html[data-star-pointer] body) {
		cursor: none;
	}

	.star-effects {
		position: fixed;
		inset: 0;
		z-index: 1000;
		overflow: hidden;
		pointer-events: none;
	}

	.star-cursor {
		position: absolute;
		inset: -8px auto auto -8px;
		width: 16px;
		height: 16px;
		visibility: hidden;
	}

	.star-cursor::after {
		content: '';
		position: absolute;
		inset: 0;
		background: radial-gradient(
			circle,
			var(--hero-tunnel-star-1) 1.5px,
			color-mix(in srgb, var(--hero-tunnel-star-1) 88%, transparent) 2.55px,
			color-mix(in srgb, var(--hero-tunnel-star-1) 65%, transparent) 3.55px,
			color-mix(in srgb, var(--hero-tunnel-star-1) 29%, transparent) 4.55px,
			transparent 5.3px
		);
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

	:global(html[data-star-pointer='active']) .star-cursor {
		visibility: visible;
	}

	.star-burst {
		--burst-duration: 380ms;
		--fragment-distance: 16px;
		--fragment-stretch: 1.5;
		--fragment-animation: var(--burst-duration) cubic-bezier(0.22, 0.61, 0.36, 1) both;
		position: absolute;
		color: var(--hero-tunnel-star-1);
		filter: drop-shadow(0 0 1.5px var(--background));
		animation: star-burst var(--burst-duration) linear both;
	}

	.star-fragment {
		position: absolute;
		inset: -4px auto auto -4px;
		width: 8px;
		height: 8px;
		animation: star-fragment var(--fragment-animation);
	}

	.star-fragment::before {
		content: '';
		position: absolute;
		inset: 0;
		background: radial-gradient(circle, currentColor 36%, transparent 72%);
		clip-path: polygon(50% 50%, 100% 29%, 100% 71%);
		transform-origin: right center;
		animation: star-fragment-stretch var(--fragment-animation);
	}

	:global(html:has(.intro.video-playing .intro-title-lens[data-active])),
	:global(html:has(.intro.video-playing .intro-title-lens[data-active]) body) {
		cursor: none;
	}

	:global(html:has(.intro.video-playing .intro-title-lens[data-active])) .star-effects {
		opacity: 0;
	}

	@keyframes star-burst {
		0%,
		35% {
			opacity: 1;
		}

		to {
			opacity: 0;
		}
	}

	@keyframes star-fragment {
		from {
			transform: rotate(var(--fragment-angle)) translateX(0) scale(1);
		}

		to {
			transform: rotate(var(--fragment-angle)) translateX(var(--fragment-distance)) scale(0.7);
		}
	}

	@keyframes star-fragment-stretch {
		from {
			transform: scaleX(1);
		}

		to {
			transform: scaleX(var(--fragment-stretch));
		}
	}
</style>
