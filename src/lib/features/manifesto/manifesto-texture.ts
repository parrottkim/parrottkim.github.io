import {
	BufferGeometry,
	Float32BufferAttribute,
	Uint32BufferAttribute,
	DoubleSide,
	Color,
	DataTexture,
	LinearFilter,
	Mesh,
	MeshBasicMaterial,
	PerspectiveCamera,
	PlaneGeometry,
	RepeatWrapping,
	RGBAFormat,
	Scene,
	ShaderMaterial,
	SRGBColorSpace,
	UnsignedByteType,
	Vector2,
	WebGLRenderer
} from 'three';

const HEIGHT_MAP_SIZE = 512;
const MANIFESTO_ASPECT = 100 / 23;
const FLIGHT_LENGTH = 18;
const CONTOUR_COUNT = 24;
const CONTOUR_RESOLUTION = 448;
const CONTOUR_HEIGHT_STEP = 0.15; // True vertical separation of neighboring isolines.
const GROUND_HEIGHT = 0; // Survey grid and middle isoline share this datum.
const REFERENCE_LEVEL = CONTOUR_COUNT / 2; // Fixed midpoint, independent of flight position.
const MINOR_HALF_WIDTH = 0.01;
const MAJOR_HALF_WIDTH = 0.023;
const OCCLUSION_CLEARANCE = 0.006;

// Deterministic, seamless value-noise field. Each lattice has independent
// values: no shared hill template, concentric scaling, or fixed sinusoidal profile.
function latticeValue(x: number, y: number, seed: number) {
	let hash = Math.imul(x + seed, 1597334677) ^ Math.imul(y + seed, 3812015801);
	hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
	return (((hash ^ (hash >>> 16)) >>> 0) / 0xffffffff) * 2 - 1;
}

function smoothNoise(u: number, v: number, cols: number, rows: number, seed: number) {
	const x = u * cols;
	const y = v * rows;
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const wrap = (i: number, n: number) => ((i % n) + n) % n;
	const x0 = wrap(ix, cols),
		x1 = wrap(ix + 1, cols);
	const y0 = wrap(iy, rows),
		y1 = wrap(iy + 1, rows);
	const fx = x - ix,
		fy = y - iy;
	// Quintic interpolation gives continuous first and second derivatives.
	const tx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
	const ty = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
	const a = latticeValue(x0, y0, seed) * (1 - tx) + latticeValue(x1, y0, seed) * tx;
	const b = latticeValue(x0, y1, seed) * (1 - tx) + latticeValue(x1, y1, seed) * tx;
	return a * (1 - ty) + b * ty;
}

function terrainElevation(u: number, v: number) {
	// Broad bends and independently displaced shoulders shift the center of
	// successive isolines instead of repeating the same scaled silhouette.
	const p = u + 0.095 * smoothNoise(u, v, 4, 3, 13) + 0.028 * smoothNoise(u, v, 9, 7, 29);
	const q = v + 0.115 * smoothNoise(u, v, 3, 4, 41) + 0.032 * smoothNoise(u, v, 8, 9, 57);
	const mass = smoothNoise(p, q, 7, 5, 73);
	const shoulders = smoothNoise(p + 0.037, q - 0.061, 12, 9, 107);
	const saddle = smoothNoise(p + q, q, 9, 7, 139);
	const localDetail = smoothNoise(p - 0.019, q + 0.033, 19, 15, 173);
	// The local blend varies across each individual hill: some shoulders merge,
	// others bifurcate, while other portions stay broad and relatively smooth.
	const variation = 0.5 + 0.5 * smoothNoise(p, q, 5, 4, 211);
	const shoulderWeight = 0.095 + 0.08 * variation;
	const saddleWeight = 0.045 + 0.035 * (1 - variation);
	const detailWeight = 0.012 + 0.023 * variation;
	return Math.max(
		0.015,
		Math.min(
			0.985,
			0.5 +
				0.275 * mass +
				shoulderWeight * shoulders +
				saddleWeight * saddle +
				detailWeight * localDetail
		)
	);
}

function createHeightMap() {
	const size = HEIGHT_MAP_SIZE;
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const u = (x + 0.5) / size;
			const v = (y + 0.5) / size;
			const elevation = terrainElevation(u, v);
			const encoded = Math.round(elevation * 65535);
			const index = (y * size + x) * 4;

			// Keep sub-contour precision while using hardware filtering on ordinary RGBA bytes.
			data[index] = encoded >>> 8;
			data[index + 1] = encoded & 255;
			data[index + 3] = 255;
		}
	}

	const map = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
	map.wrapS = RepeatWrapping;
	map.wrapT = RepeatWrapping;
	map.minFilter = LinearFilter;
	map.magFilter = LinearFilter;
	map.needsUpdate = true;
	return map;
}

// Marching squares extracts each level as actual geometry, not a painted isoline.
// Coordinates are in the ground plane's local XY system; local Z is real elevation.
function createTerrainGeometry(tileWidth: number) {
	const n = CONTOUR_RESOLUTION;
	const stride = n + 1;
	const field = new Float32Array(stride * stride);
	let minimumLevel = Infinity;
	let maximumLevel = -Infinity;
	for (let y = 0; y <= n; y++) {
		for (let x = 0; x <= n; x++) {
			const i = y * stride + x;
			field[i] = terrainElevation(x / n - 0.5, y / n) * CONTOUR_COUNT;
			minimumLevel = Math.min(minimumLevel, field[i]);
			maximumLevel = Math.max(maximumLevel, field[i]);
		}
	}

	// Extract all valid levels, including those below the survey datum.
	const bottomLevel = Math.max(1, Math.ceil(minimumLevel));
	const topLevel = Math.min(CONTOUR_COUNT - 1, Math.floor(maximumLevel));
	const levelToHeight = (level: number) =>
		GROUND_HEIGHT + (level - REFERENCE_LEVEL) * CONTOUR_HEIGHT_STEP;

	const positions: number[] = [];
	const sides: number[] = [];
	const indexContour: number[] = [];
	const indices: number[] = [];
	const wrap = (i: number) => ((i % n) + n) % n;
	const sample = (x: number, y: number) => field[wrap(y) * stride + wrap(x)];
	const gradient = (x: number, y: number) => [
		((sample(x + 1, y) - sample(x - 1, y)) * n) / (2 * tileWidth),
		((sample(x, y + 1) - sample(x, y - 1)) * n) / (2 * FLIGHT_LENGTH)
	];

	// Each crossing is shared by adjacent cells. Two vertices form a thin,
	// continuous ribbon in a constant-height horizontal plane, not a solid tube.
	const rings = new Map<number, number>();
	const edgeSpan = stride * stride;
	function ring(x: number, y: number, vertical: boolean, level: number) {
		const key = (level * 2 + Number(vertical)) * edgeSpan + y * stride + x;
		const existing = rings.get(key);
		if (existing !== undefined) return existing;
		const bx = x + (vertical ? 0 : 1);
		const by = y + (vertical ? 1 : 0);
		const a = field[y * stride + x];
		const b = field[by * stride + bx];
		const t = Math.max(0, Math.min(1, (level - a) / (b - a)));
		const px = ((x + (bx - x) * t) / n - 0.5) * tileWidth;
		const py = ((y + (by - y) * t) / n) * FLIGHT_LENGTH;
		const ga = gradient(x, y);
		const gb = gradient(bx, by);
		let gx = ga[0] + (gb[0] - ga[0]) * t;
		let gy = ga[1] + (gb[1] - ga[1]) * t;
		const length = Math.hypot(gx, gy);
		if (length > 1e-8) {
			gx /= length;
			gy /= length;
		} else {
			gx = 1;
			gy = 0;
		}
		const major = level % 5 === 0;
		const halfWidth = major ? MAJOR_HALF_WIDTH : MINOR_HALF_WIDTH;
		const height = levelToHeight(level);
		const first = positions.length / 3;
		for (const side of [-1, 1]) {
			positions.push(px + gx * halfWidth * side, py + gy * halfWidth * side, height);
			sides.push(side);
			indexContour.push(major ? 1 : 0);
		}
		rings.set(key, first);
		return first;
	}

	function connect(a: number, b: number) {
		indices.push(a, b, a + 1, a + 1, b, b + 1);
	}

	for (let y = 0; y < n; y++) {
		for (let x = 0; x < n; x++) {
			const a = field[y * stride + x];
			const b = field[y * stride + x + 1];
			const c = field[(y + 1) * stride + x + 1];
			const d = field[(y + 1) * stride + x];
			const first = Math.max(bottomLevel, Math.ceil(Math.min(a, b, c, d)));
			const last = Math.min(topLevel, Math.floor(Math.max(a, b, c, d)));
			for (let level = first; level <= last; level++) {
				const sa = a >= level,
					sb = b >= level,
					sc = c >= level,
					sd = d >= level;
				const edges = [
					sa !== sb ? ring(x, y, false, level) : -1,
					sb !== sc ? ring(x + 1, y, true, level) : -1,
					sd !== sc ? ring(x, y + 1, false, level) : -1,
					sa !== sd ? ring(x, y, true, level) : -1
				];
				const crossings = edges.filter((edge) => edge >= 0);
				if (crossings.length === 2) connect(crossings[0], crossings[1]);
				else if (crossings.length === 4) {
					// Asymptotic decider resolves the ambiguous saddle-cell topology.
					const determinant = (a - level) * (c - level) - (b - level) * (d - level);
					if (determinant >= 0) {
						connect(edges[0], edges[1]);
						connect(edges[2], edges[3]);
					} else {
						connect(edges[3], edges[0]);
						connect(edges[1], edges[2]);
					}
				}
			}
		}
	}

	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('aSide', new Float32BufferAttribute(sides, 1));
	geometry.setAttribute('aIndexContour', new Float32BufferAttribute(indexContour, 1));
	geometry.setIndex(indices);
	geometry.computeBoundingSphere();

	// A depth-only surface uses the same sampled field and elevation mapping.
	// Lower it just enough to accommodate each horizontal ribbon's width.
	// The ground is already drawn before this pass, so no solid terrain color
	// or opaque surface will replace the survey grid.
	const occlusionPositions = new Float32Array(stride * stride * 3);
	const occlusionIndices = new Uint32Array(n * n * 6);
	for (let y = 0; y <= n; y++) {
		for (let x = 0; x <= n; x++) {
			const i = y * stride + x;
			const [gx, gy] = gradient(x, y);
			const clearance =
				OCCLUSION_CLEARANCE + Math.hypot(gx, gy) * CONTOUR_HEIGHT_STEP * MAJOR_HALF_WIDTH;
			occlusionPositions[i * 3] = (x / n - 0.5) * tileWidth;
			occlusionPositions[i * 3 + 1] = (y / n) * FLIGHT_LENGTH;
			occlusionPositions[i * 3 + 2] = levelToHeight(field[i]) - clearance;
		}
	}
	let j = 0;
	for (let y = 0; y < n; y++) {
		for (let x = 0; x < n; x++) {
			const a = y * stride + x;
			const b = a + 1;
			const c = a + stride + 1;
			const d = a + stride;
			occlusionIndices.set([a, b, d, b, c, d], j);
			j += 6;
		}
	}
	const occlusionGeometry = new BufferGeometry();
	occlusionGeometry.setAttribute('position', new Float32BufferAttribute(occlusionPositions, 3));
	occlusionGeometry.setIndex(new Uint32BufferAttribute(occlusionIndices, 1));
	occlusionGeometry.computeBoundingSphere();
	return { contourGeometry: geometry, occlusionGeometry };
}

const vertexShader = /* glsl */ `
	varying vec2 vGround;

	void main() {
		vGround = position.xy + vec2(0.0, 6.0);
		gl_Position = projectionMatrix * modelViewMatrix * vec4(vGround, ${GROUND_HEIGHT.toFixed(1)}, 1.0);
	}
`;

const fragmentShader = /* glsl */ `
	precision highp float;

	uniform sampler2D uHeightMap;
	uniform vec2 uMapScale;
	uniform float uGridScale;
	uniform float uReveal;
	uniform float uReflection;
	uniform float uTime;
	uniform float uFlightOffset;
	uniform vec2 uResolution;
	uniform vec2 uViewScale;
	uniform vec3 uBase;
	uniform vec3 uSurface;
	uniform vec3 uAccent;
	uniform vec3 uForeground;

	varying vec2 vGround;

	float strokeIntegral(float level, float halfWidth) {
		float offset = level + halfWidth;
		float width = halfWidth * 2.0;
		return floor(offset) * width + min(fract(offset), width);
	}

	float filteredStroke(float level, float footprint, float halfWidth) {
		// Average the repeating stroke across a pixel instead of sampling its center.
		float radius = max(footprint * 0.5, 0.0005);
		float end = strokeIntegral(level + radius, halfWidth);
		float start = strokeIntegral(level - radius, halfWidth);
		return clamp((end - start) / (2.0 * radius), 0.0, 1.0);
	}

	void main() {
		vec2 ground = vGround - vec2(0.0, uFlightOffset);
		vec2 encodedHeight = texture2D(uHeightMap, ground * uMapScale).rg;
		float elevation = dot(encodedHeight, vec2(256.0, 1.0)) / 257.0;

		vec2 grid = ground * uGridScale;
		vec2 gridFootprint = fwidth(grid);
		vec2 gridWidth = clamp(gridFootprint * 0.53, 0.002, 0.055);
		float axes = max(
			filteredStroke(grid.x, gridFootprint.x, gridWidth.x),
			filteredStroke(grid.y, gridFootprint.y, gridWidth.y)
		);
		// Crosshair marks exist only at integer grid intersections.
		// No sample dots are drawn anywhere inside the grid cells.
		vec2 node = abs(fract(grid + 0.5) - 0.5);
		vec2 aa = max(gridFootprint * 0.55, vec2(0.001));
		vec2 armWidth = clamp(gridFootprint * 0.78, 0.004, 0.025);
		float armLength = 0.070;
		vec2 arm = 1.0 - smoothstep(vec2(armLength) - aa, vec2(armLength) + aa, node);
		vec2 core = 1.0 - smoothstep(max(vec2(0.0), armWidth - aa), armWidth + aa, node);
		float crosshair = max(arm.x * core.y, arm.y * core.x);
		crosshair *= 1.0 - smoothstep(0.075, 0.20, max(gridFootprint.x, gridFootprint.y));

		vec2 screen = 0.5 + (gl_FragCoord.xy / uResolution - 0.5) * uViewScale;
		float edge = screen.y + 0.035 * sin(screen.x * 7.5);
		float reveal = smoothstep(-0.055, 0.15, mix(-0.23, 1.23, uReveal) - edge);
		float dark = 1.0 - step(0.36, dot(uBase, vec3(0.2126, 0.7152, 0.0722)));
		vec3 plate = mix(uBase, uBase * 0.47, dark);
		plate = mix(plate, uSurface, 0.025 * smoothstep(0.30, 0.72, elevation));
		float survey = max(axes * mix(0.20, 0.26, dark), crosshair * mix(0.66, 0.85, dark));
		vec3 color = mix(plate, uAccent, survey);
		gl_FragColor = vec4(mix(uBase, color, reveal), 1.0);
		#include <colorspace_fragment>
	}
`;

const contourVertexShader = /* glsl */ `
	attribute float aIndexContour;
	attribute float aSide;
	varying float vIndexContour;
	varying float vSide;
	void main() {
		vIndexContour = aIndexContour;
		vSide = aSide;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	}
`;

const contourFragmentShader = /* glsl */ `
	precision highp float;
	uniform float uReveal;
	uniform float uReflection;
	uniform float uTime;
	uniform vec2 uResolution;
	uniform vec2 uViewScale;
	uniform vec3 uBase;
	uniform vec3 uAccent;
	uniform vec3 uForeground;
	varying float vIndexContour;
	varying float vSide;

	void main() {
		vec2 screen = 0.5 + (gl_FragCoord.xy / uResolution - 0.5) * uViewScale;
		float edge = screen.y + 0.035 * sin(screen.x * 7.5);
		float reveal = smoothstep(-0.055, 0.15, mix(-0.23, 1.23, uReveal) - edge);
		if (reveal < 0.003) discard;
		float diagonal = screen.y + (screen.x - 0.5) * 0.22;
		float sweep = mix(-0.32, 1.32, uReflection);
		float drift = mix(-0.32, 1.32, fract(uTime * 0.16));
		float glint = 1.0 - smoothstep(0.0, 0.17, abs(diagonal - sweep));
		float shimmer = 1.0 - smoothstep(0.0, 0.20, abs(diagonal - drift));
		float dark = 1.0 - step(0.36, dot(uBase, vec3(0.2126, 0.7152, 0.0722)));
		vec3 minorInk = mix(uAccent, uForeground, mix(0.08, 0.78, dark));
		vec3 majorInk = mix(uAccent, uForeground, mix(0.35, 0.95, dark));
		vec3 ink = mix(minorInk, majorInk, vIndexContour);
		float edgeAA = clamp(fwidth(vSide) * 0.85, 0.035, 1.0);
		float coverage = 1.0 - smoothstep(1.0 - edgeAA, 1.0, abs(vSide));
		if (coverage < 0.015) discard;
		float strength = mix(mix(0.57, 0.77, dark), mix(0.90, 0.99, dark), vIndexContour);
		strength = clamp(strength + vIndexContour * (0.05 * glint + 0.025 * shimmer), 0.0, 1.0);
		gl_FragColor = vec4(ink, reveal * coverage * strength);
		#include <colorspace_fragment>
	}
`;

export function createManifestoRenderer() {
	let renderer: WebGLRenderer;

	try {
		renderer = new WebGLRenderer({
			alpha: true,
			antialias: true,
			powerPreference: 'high-performance'
		});
	} catch {
		return null;
	}

	renderer.outputColorSpace = SRGBColorSpace;
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));

	const heightMap = createHeightMap();
	const tileWidth = MANIFESTO_ASPECT * 5.5;
	const uniforms = {
		uHeightMap: { value: heightMap },
		uMapScale: { value: new Vector2(1 / tileWidth, 1 / FLIGHT_LENGTH) },
		uGridScale: { value: 10 / FLIGHT_LENGTH },
		uReveal: { value: 0 },
		uReflection: { value: 0 },
		uTime: { value: 0 },
		uFlightOffset: { value: 0 },
		uResolution: { value: new Vector2(1, 1) },
		uViewScale: { value: new Vector2(1, 1) },
		uBase: { value: new Color() },
		uSurface: { value: new Color() },
		uAccent: { value: new Color() },
		uForeground: { value: new Color() }
	};
	const material = new ShaderMaterial({
		vertexShader,
		fragmentShader,
		uniforms,
		// The survey plane is drawn first without recording depth: negative
		// contours remain visible and coplanar zero-level ribbons do not fight it.
		depthTest: false,
		depthWrite: false
	});
	const geometry = new PlaneGeometry(MANIFESTO_ASPECT * 12, 20);
	const mesh = new Mesh(geometry, material);
	const scene = new Scene();
	const camera = new PerspectiveCamera(30, MANIFESTO_ASPECT, 0.1, 30);

	mesh.rotation.x = -Math.PI / 2;
	mesh.frustumCulled = false;
	mesh.renderOrder = 0;
	scene.add(mesh);
	const { contourGeometry, occlusionGeometry } = createTerrainGeometry(tileWidth);
	const occlusionMaterial = new MeshBasicMaterial({
		side: DoubleSide,
		colorWrite: false,
		depthTest: true,
		depthWrite: true
	});
	// Resolve the closest visible contour fragment before blending colors.
	// Using the same shaders preserves the reveal and antialiased edge discard.
	const contourDepthMaterial = new ShaderMaterial({
		vertexShader: contourVertexShader,
		fragmentShader: contourFragmentShader,
		uniforms,
		side: DoubleSide,
		colorWrite: false,
		depthTest: true,
		depthWrite: true
	});
	const contourMaterial = new ShaderMaterial({
		vertexShader: contourVertexShader,
		fragmentShader: contourFragmentShader,
		uniforms,
		side: DoubleSide,
		transparent: true,
		depthTest: true,
		depthWrite: false
	});
	// Periodic copies cover the camera throughout the flight loop.
	// Local ground Y maps to negative world Z after the -90 degree rotation.
	const contourTiles = [-2, -1, 0, 1].map((tile) => {
		const contour = new Mesh(contourGeometry, contourMaterial);
		const occluder = new Mesh(occlusionGeometry, occlusionMaterial);
		const depthContour = new Mesh(contourGeometry, contourDepthMaterial);
		occluder.renderOrder = 1;
		depthContour.renderOrder = 2;
		contour.renderOrder = 3;
		const layers = [occluder, depthContour, contour];
		for (const layer of layers) {
			layer.rotation.x = -Math.PI / 2;
			layer.position.z = -tile * FLIGHT_LENGTH;
			scene.add(layer);
		}
		return { layers, tile };
	});

	camera.position.set(0, 5.0, 4.6);
	camera.lookAt(0, 0.35, 0);

	function resize(width: number, height: number) {
		// Cover the canvas by cropping the fixed-aspect view without resizing the terrain.
		const viewWidth = Math.max(width, height * MANIFESTO_ASPECT);
		const viewHeight = viewWidth / MANIFESTO_ASPECT;
		camera.setViewOffset(
			viewWidth,
			viewHeight,
			(viewWidth - width) / 2,
			(viewHeight - height) / 2,
			width,
			height
		);
		uniforms.uViewScale.value.set(width / viewWidth, height / viewHeight);
		renderer.setSize(width, height, false);
		renderer.getDrawingBufferSize(uniforms.uResolution.value);
	}

	function render() {
		for (const { layers, tile } of contourTiles) {
			const z = -(tile * FLIGHT_LENGTH + uniforms.uFlightOffset.value);
			for (const layer of layers) layer.position.z = z;
		}
		renderer.render(scene, camera);
	}

	// Upload the buffers and compile the shaders while the loading screen is still up.
	resize(Math.ceil(MANIFESTO_ASPECT), 1);
	render();

	return {
		canvas: renderer.domElement,
		uniforms,
		resize,
		render,
		dispose() {
			geometry.dispose();
			contourGeometry.dispose();
			occlusionGeometry.dispose();
			contourMaterial.dispose();
			contourDepthMaterial.dispose();
			occlusionMaterial.dispose();
			heightMap.dispose();
			material.dispose();
			renderer.dispose();
		}
	};
}

export function bindManifestoTexture(
	host: HTMLElement,
	section: HTMLElement,
	prepared: ReturnType<typeof createManifestoRenderer>
) {
	if (!prepared) {
		return {
			setRevealProgress(progress: number) {
				host.style.setProperty('--manifesto-reveal', `${progress * 100}%`);
			},
			setReflectionProgress() {},
			destroy() {
				host.style.removeProperty('--manifesto-reveal');
			}
		};
	}

	const { canvas, uniforms, resize, render, dispose } = prepared;
	canvas.style.visibility = 'hidden';
	host.append(canvas);
	host.setAttribute('data-webgl', '');

	function syncColors() {
		const palette = getComputedStyle(section);
		uniforms.uBase.value.set(palette.getPropertyValue('--background').trim());
		uniforms.uSurface.value.set(palette.getPropertyValue('--surface').trim());
		uniforms.uAccent.value.set(palette.getPropertyValue('--primary').trim());
		uniforms.uForeground.value.set(palette.getPropertyValue('--foreground').trim());
	}

	function resizeToHost() {
		resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
	}

	let frame = 0;
	let lastRender: number | undefined;
	let inView = false;

	function animate(now: number) {
		const elapsed = now - (lastRender ?? now);
		if (lastRender === undefined || elapsed >= 15) {
			uniforms.uTime.value += Math.min(elapsed, 100) / 1000;
			uniforms.uFlightOffset.value = (uniforms.uTime.value * 0.68) % FLIGHT_LENGTH;
			lastRender = now;
			render();
		}
		frame = requestAnimationFrame(animate);
	}

	function syncAnimation() {
		if (uniforms.uReveal.value > 0 && inView && !document.hidden) {
			if (!frame) {
				resizeToHost();
				frame = requestAnimationFrame(animate);
			}
		} else {
			cancelAnimationFrame(frame);
			frame = 0;
			lastRender = undefined;
		}
	}

	const resizeObserver = new ResizeObserver(() => {
		if (frame) resizeToHost();
	});
	const intersectionObserver = new IntersectionObserver(([entry]) => {
		inView = entry.isIntersecting;
		syncAnimation();
	});
	const themeObserver = new MutationObserver(syncColors);
	syncColors();
	resizeObserver.observe(host);
	intersectionObserver.observe(section);
	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-theme']
	});
	document.addEventListener('visibilitychange', syncAnimation);

	return {
		setRevealProgress(progress: number) {
			if (progress === uniforms.uReveal.value) return;
			const revealed = progress > 0;
			const wasRevealed = uniforms.uReveal.value > 0;
			if (revealed !== wasRevealed) {
				canvas.style.visibility = revealed ? 'visible' : 'hidden';
			}
			uniforms.uReveal.value = progress;
			syncAnimation();
		},
		setReflectionProgress(progress: number) {
			uniforms.uReflection.value = progress;
		},
		destroy() {
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			intersectionObserver.disconnect();
			themeObserver.disconnect();
			document.removeEventListener('visibilitychange', syncAnimation);
			host.removeAttribute('data-webgl');
			canvas.remove();
			dispose();
		}
	};
}
