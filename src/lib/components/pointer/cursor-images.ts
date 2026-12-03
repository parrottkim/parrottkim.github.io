const SIZE = 48;
const CENTER = SIZE / 2;
const CORE_RADIUS = 5.3;
const SHRINK_FRAMES = 4;
const RAY_FRAMES = 16;
const FRAGMENT_ANGLES = Array.from({ length: 8 }, (_, index) => (index * Math.PI) / 4);

export function createStarCursorImages(color: string) {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = SIZE;
	const ctx = canvas.getContext('2d');
	if (!ctx) return { idle: 'auto', burst: [] };

	function encodeFrame(context: CanvasRenderingContext2D) {
		context.globalCompositeOperation = 'source-in';
		context.fillStyle = color || '#000';
		context.fillRect(0, 0, SIZE, SIZE);
		context.globalCompositeOperation = 'source-over';
		return `url("${canvas.toDataURL()}") ${CENTER} ${CENTER}, auto`;
	}

	function drawCore(context: CanvasRenderingContext2D, radius: number) {
		context.clearRect(0, 0, SIZE, SIZE);
		const core = context.createRadialGradient(CENTER, CENTER, 0, CENTER, CENTER, radius);
		core.addColorStop(0, '#000');
		core.addColorStop(1.5 / CORE_RADIUS, '#000');
		core.addColorStop(2.55 / CORE_RADIUS, 'rgba(0, 0, 0, 0.88)');
		core.addColorStop(3.55 / CORE_RADIUS, 'rgba(0, 0, 0, 0.65)');
		core.addColorStop(4.55 / CORE_RADIUS, 'rgba(0, 0, 0, 0.29)');
		core.addColorStop(1, 'transparent');
		context.fillStyle = core;
		context.fillRect(0, 0, SIZE, SIZE);
		return encodeFrame(context);
	}

	const idle = drawCore(ctx, CORE_RADIUS);
	const shrink = Array.from({ length: SHRINK_FRAMES }, (_, frame) => {
		const progress = (frame + 1) / SHRINK_FRAMES;
		return drawCore(ctx, CORE_RADIUS - (CORE_RADIUS - 1.4) * progress ** 1.4);
	});

	const rays = Array.from({ length: RAY_FRAMES }, (_, frame) => {
		const progress = frame / (RAY_FRAMES - 1);
		const spread = 1 - (1 - progress) ** 2;
		const distance = 2.8 + (16 - 2.8) * spread;
		const remaining = 1 - Math.max(0, (progress - 0.2) / 0.8);
		const length = 1.4 + 3.6 * remaining ** 1.3;
		ctx.clearRect(0, 0, SIZE, SIZE);
		ctx.save();
		ctx.translate(CENTER, CENTER);
		// End on a faint ray instead of an entirely transparent native cursor.
		ctx.globalAlpha = 0.055 + 0.945 * remaining ** 2;
		ctx.strokeStyle = '#000';
		ctx.lineCap = 'round';
		ctx.lineWidth = 1;

		for (const angle of FRAGMENT_ANGLES) {
			ctx.save();
			ctx.rotate(angle);
			ctx.translate(distance, 0);
			ctx.beginPath();
			ctx.moveTo(0, 0);
			ctx.lineTo(length, 0);
			ctx.stroke();
			ctx.restore();
		}

		ctx.restore();
		return encodeFrame(ctx);
	});

	return { idle, burst: [...shrink, ...rays] };
}
