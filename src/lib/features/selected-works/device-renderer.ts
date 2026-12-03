import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { PhonePose } from './projects';

type Screen = HTMLCanvasElement | HTMLImageElement;

type DeviceAppearance = {
	solidOpacity: number;
	outlineProgress: number;
};

type OutlineBeat = { start: number; end: number; primary?: boolean; threshold?: number };

// Draw the major contours first; then the camera rings and smaller components.
// Front-side details are also complete by the time the model turns to the front.
const outlineBeats = new Map<string, OutlineBeat>([
	['frame', { start: 0, end: 0.5, primary: true, threshold: 12 }],
	['back_panel_outer', { start: 0.14, end: 0.58, primary: true }],
	['display_bezel_outer', { start: 0.12, end: 0.58, primary: true }],
	['display_mask', { start: 0.24, end: 0.66 }],
	['screen', { start: 0.28, end: 0.7 }],
	['rear_camera_island_surface', { start: 0.32, end: 0.65, primary: true }],
	['rear_camera_left_part_011', { start: 0.49, end: 0.78 }],
	['rear_camera_upper_right_part_028', { start: 0.56, end: 0.86 }],
	['rear_camera_lower_right_part_047', { start: 0.63, end: 0.93 }],
	['rear_flash_part_05', { start: 0.76, end: 0.94 }],
	['rear_sensor_surface', { start: 0.8, end: 1 }],
	['front_sensor_surface_01', { start: 0.74, end: 0.94 }],
	['front_sensor_surface_02', { start: 0.68, end: 0.92 }],
	['left_upper_button_cap', { start: 0.55, end: 0.82 }],
	['power_button_cap', { start: 0.55, end: 0.82 }],
	['volume_lower_cap', { start: 0.67, end: 0.94 }],
	['volume_upper_cap', { start: 0.61, end: 0.88 }],
	['right_lower_control_outer', { start: 0.73, end: 1 }]
]);

/** Follow connected edge chains, longest contour first, instead of triangle order. */
function orderEdgeSegments(geometry: THREE.BufferGeometry) {
	const positions = geometry.getAttribute('position');
	const count = positions.count / 2;
	const vertices = new Map<string, number[]>();
	const keys: [string, string][] = [];
	const keyAt = (index: number) =>
		[positions.getX(index), positions.getY(index), positions.getZ(index)]
			.map((value) => Math.round(value * 10000))
			.join(':');

	for (let index = 0; index < count; index++) {
		const pair: [string, string] = [keyAt(index * 2), keyAt(index * 2 + 1)];
		keys.push(pair);
		for (const key of pair) {
			const adjacent = vertices.get(key) ?? [];
			adjacent.push(index);
			vertices.set(key, adjacent);
		}
	}

	const used = new Set<number>();
	const chains: { positions: number[]; length: number }[] = [];
	function walk(index: number, from: string) {
		const chain: number[] = [];
		let length = 0;
		let current = index;
		while (!used.has(current)) {
			used.add(current);
			const reverse = keys[current][0] !== from;
			const first = current * 2 + (reverse ? 1 : 0);
			const second = current * 2 + (reverse ? 0 : 1);
			const ax = positions.getX(first), ay = positions.getY(first), az = positions.getZ(first);
			const bx = positions.getX(second), by = positions.getY(second), bz = positions.getZ(second);
			chain.push(ax, ay, az, bx, by, bz);
			length += Math.hypot(bx - ax, by - ay, bz - az);
			from = keys[current][reverse ? 0 : 1];
			const next = vertices.get(from)?.find((segment) => !used.has(segment));
			if (next === undefined) break;
			current = next;
		}
		if (chain.length) chains.push({ positions: chain, length });
	}
	// Open contours start at a real endpoint; remaining edges form closed loops or branches.
	for (const [key, adjacent] of vertices) {
		if (adjacent.length === 1 && !used.has(adjacent[0])) walk(adjacent[0], key);
	}
	for (let index = 0; index < count; index++) {
		if (!used.has(index)) walk(index, keys[index][0]);
	}
	chains.sort((a, b) => b.length - a.length);
	return new Float32Array(chains.flatMap((chain) => chain.positions));
}

type OutlineStroke = {
	geometry: LineSegmentsGeometry;
	positions: Float32Array;
	distances: Float64Array;
	beat: OutlineBeat;
	partial: number;
};

function revealStroke(stroke: OutlineStroke, progress: number) {
	const { geometry, positions, distances, beat } = stroke;
	const count = positions.length / 6;
	const end = geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute;
	// Restore the previous partial segment before shortening the new one.
	if (stroke.partial >= 0) {
		const offset = stroke.partial * 6;
		end.setXYZ(stroke.partial, positions[offset + 3], positions[offset + 4], positions[offset + 5]);
		stroke.partial = -1;
		end.data.needsUpdate = true;
	}
	const amount = THREE.MathUtils.clamp((progress - beat.start) / (beat.end - beat.start), 0, 1);
	if (amount <= 0 || amount >= 1) {
		geometry.instanceCount = amount <= 0 ? 0 : count;
		return;
	}
	const target = distances[count] * amount;
	// Find the current segment by arc length, not number of vertices.
	let low = 0, high = count;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		if (distances[middle + 1] <= target) low = middle + 1;
		else high = middle;
	}
	geometry.instanceCount = low;
	if (low >= count) return;
	const span = distances[low + 1] - distances[low];
	const fraction = span > 0 ? (target - distances[low]) / span : 0;
	if (fraction <= 0) return;
	const offset = low * 6;
	end.setXYZ(
		low,
		THREE.MathUtils.lerp(positions[offset], positions[offset + 3], fraction),
		THREE.MathUtils.lerp(positions[offset + 1], positions[offset + 4], fraction),
		THREE.MathUtils.lerp(positions[offset + 2], positions[offset + 5], fraction)
	);
	stroke.partial = low;
	end.data.needsUpdate = true;
	geometry.instanceCount = low + 1;
}

const silverPhoneFinish = new Map([
	['back_logo_dark_material.002', { color: 0xc1c7ce, metalness: 0.82, roughness: 0.19 }],
	['back_translucent_material.002', { color: 0xe5e8ed, metalness: 0.04, roughness: 0.24 }],
	['back_panel_inner_material.002', { color: 0xeceef2, metalness: 0.12, roughness: 0.56 }],
	['back_panel_coated_material.002', { color: 0xf4f5f8, metalness: 0, roughness: 0.58 }],
	['rear_camera_island_material.002', { color: 0xeef0f3, metalness: 0.04, roughness: 0.28 }],
	['metal_detail_material.002', { color: 0xdce0e5, metalness: 0.88, roughness: 0.21 }],
	['frame_detail_material.002', { color: 0xc3c9d0, metalness: 0.85, roughness: 0.24 }],
	['frame_dark_material.002', { color: 0xe4e7eb, metalness: 0.89, roughness: 0.16 }],
	['side_control_metal_material.002', { color: 0xd5dbe1, metalness: 0.85, roughness: 0.2 }],
	['side_control_dark_material.002', { color: 0xc2c8ce, metalness: 0.52, roughness: 0.29 }]
]);

export function createDeviceRenderer(container: HTMLElement, model: THREE.Object3D) {
	const phone = model.clone();
	const screen = phone.getObjectByName('screen');
	if (!(screen instanceof THREE.Mesh) || !screen.geometry.hasAttribute('uv')) return;

	const bounds = new THREE.Box3().setFromObject(phone);
	const center = bounds.getCenter(new THREE.Vector3());
	const height = bounds.getSize(new THREE.Vector3()).y;
	phone.position.sub(center);

	const pivot = new THREE.Group();
	pivot.rotation.order = 'ZXY';
	// The depth-only clone and solid phone share exactly the same pivot and camera.
	const outlinePhone = phone.clone();
	const depthMaterial = new THREE.MeshBasicMaterial({
		colorWrite: false,
		depthWrite: true,
		polygonOffset: true,
		polygonOffsetFactor: 1,
		polygonOffsetUnits: 1
	});
	// Screen-space line widths stay legible even on high-DPI displays.
	const createLineMaterial = (linewidth: number) => new LineMaterial({
		color: 0x202522,
		linewidth,
		worldUnits: false,
		depthTest: true,
		depthWrite: false,
		polygonOffset: true,
		polygonOffsetFactor: -1,
		polygonOffsetUnits: -1,
		toneMapped: false
	});
	const primaryLineMaterial = createLineMaterial(1.75);
	const detailLineMaterial = createLineMaterial(1.25);
	const lineMaterials = [primaryLineMaterial, detailLineMaterial];
	const outlineEdges: OutlineStroke[] = [];
	const outlineMeshes: THREE.Mesh[] = [];
	outlinePhone.traverse((object) => {
		if (object instanceof THREE.Mesh) outlineMeshes.push(object);
	});
	for (const mesh of outlineMeshes) {
		mesh.material = depthMaterial;
		const beat = outlineBeats.get(mesh.name);
		if (!beat) continue;
		const edges = new THREE.EdgesGeometry(mesh.geometry, beat.threshold ?? 25);
		const positions = orderEdgeSegments(edges);
		edges.dispose();
		if (!positions.length) continue;
		const geometry = new LineSegmentsGeometry().setPositions(positions.slice());
		const count = positions.length / 6;
		const distances = new Float64Array(count + 1);
		for (let index = 0; index < count; index++) {
			const offset = index * 6;
			distances[index + 1] = distances[index] + Math.hypot(
				positions[offset + 3] - positions[offset],
				positions[offset + 4] - positions[offset + 1],
				positions[offset + 5] - positions[offset + 2]
			);
		}
		geometry.instanceCount = 0;
		const lines = new LineSegments2(geometry, beat.primary ? primaryLineMaterial : detailLineMaterial);
		lines.renderOrder = 1;
		lines.frustumCulled = false;
		mesh.add(lines);
		outlineEdges.push({ geometry, positions, distances, beat, partial: -1 });
	}
	outlinePhone.visible = false;
	pivot.add(phone, outlinePhone);
	const scene = new THREE.Scene();
	scene.add(pivot, new THREE.HemisphereLight(0xf1f5ff, 0xa8a29a, 0.55));
	const key = new THREE.DirectionalLight(0xffffff, 2.2);
	key.position.set(-3, 4, 5);
	const rim = new THREE.DirectionalLight(0xffffff, 2.4);
	rim.position.set(4, 2, -2);
	scene.add(key, rim);

	const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.domElement.setAttribute('aria-hidden', 'true');
	// Copy the outline pass immediately into a 2D canvas; reuse the existing WebGL
	// context for the solid pass instead of allocating a second WebGL renderer.
	const outlineCanvas = document.createElement('canvas');
	const context = outlineCanvas.getContext('2d');
	if (!context) {
		outlineEdges.forEach(({ geometry }) => geometry.dispose());
		depthMaterial.dispose();
		lineMaterials.forEach((material) => material.dispose());
		renderer.dispose();
		return;
	}
	const outlineContext = context;
	outlineCanvas.setAttribute('aria-hidden', 'true');
	outlineCanvas.style.opacity = '0';
	renderer.domElement.style.opacity = '0';

	const room = new RoomEnvironment();
	const pmrem = new THREE.PMREMGenerator(renderer);
	let reflections: ReturnType<THREE.PMREMGenerator['fromScene']> | undefined;
	try {
		reflections = pmrem.fromScene(room, 0.04);
	} catch (error) {
		renderer.setRenderTarget(null);
		console.warn('[Selected Work] Studio reflections unavailable', error);
	} finally {
		room.dispose();
		pmrem.dispose();
	}
	scene.environment = reflections?.texture ?? null;
	scene.environmentIntensity = 0.7;

	container.append(renderer.domElement, outlineCanvas);

	const lightMaterials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
	const bodyParts: {
		mesh: THREE.Mesh;
		dark: THREE.MeshStandardMaterial;
		light: THREE.MeshStandardMaterial;
	}[] = [];
	phone.traverse((mesh) => {
		if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial))
			return;
		const dark = mesh.material;
		const finish = silverPhoneFinish.get(dark.name);
		if (!finish) return;

		let light = lightMaterials.get(dark);
		if (!light) {
			light = dark.clone();
			light.color.set(finish.color);
			light.metalness = finish.metalness;
			light.roughness = finish.roughness;
			// The original maps bake in the dark finish. Keep the normal maps for surface detail.
			light.map = null;
			light.metalnessMap = null;
			light.roughnessMap = null;
			if (light instanceof THREE.MeshPhysicalMaterial) {
				light.specularColor.set(0xffffff);
				light.clearcoatRoughness = 0.48;
				light.clearcoatRoughnessMap = null;
			}
			lightMaterials.set(dark, light);
		}
		bodyParts.push({ mesh, dark, light });
	});

	const material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
	screen.material = material;
	const textures = new Map<Screen, THREE.Texture>();
	const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 10);
	const cameraDistance = height / (2 * 0.79 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
	let viewDistance = cameraDistance;
	let pullback = 0;
	let width = 0;
	let viewportHeight = 0;
	let ready = false;
	let solidOpacity = 0;
	let outlineProgress = 0;
	let currentSource: Screen | undefined;

	function draw() {
		if (!ready || !width || !viewportHeight) return;
		camera.position.z = viewDistance * (1 + pullback);
		const outlineOpacity = 1 - solidOpacity;
		renderer.domElement.style.opacity = String(solidOpacity);
		outlineCanvas.style.opacity = String(outlineOpacity);

		if (outlineOpacity > 0 && outlineProgress > 0) {
			for (const stroke of outlineEdges) revealStroke(stroke, outlineProgress);
			phone.visible = false;
			outlinePhone.visible = true;
			renderer.render(scene, camera);
			outlineContext.clearRect(0, 0, outlineCanvas.width, outlineCanvas.height);
			outlineContext.drawImage(renderer.domElement, 0, 0);
		} else if (outlineOpacity > 0) {
			outlineContext.clearRect(0, 0, outlineCanvas.width, outlineCanvas.height);
		}

		outlinePhone.visible = false;
		phone.visible = true;
		if (solidOpacity > 0) renderer.render(scene, camera);
	}

	const themeRoot = document.documentElement;
	function updateTheme() {
		const isDark = themeRoot.dataset.theme === 'dark';
		const foreground = getComputedStyle(themeRoot).getPropertyValue('--foreground').trim();
		for (const line of lineMaterials) line.color.set(foreground || (isDark ? '#eeeeee' : '#202522'));
		for (const { mesh, dark, light } of bodyParts) mesh.material = isDark ? dark : light;
		draw();
	}
	updateTheme();
	const themeObserver = new MutationObserver(updateTheme);
	themeObserver.observe(themeRoot, { attributes: true, attributeFilter: ['data-theme'] });

	function resize() {
		if (width === container.clientWidth && viewportHeight === container.clientHeight) return;
		width = container.clientWidth;
		viewportHeight = container.clientHeight;
		if (!width || !viewportHeight) return;
		camera.aspect = width / viewportHeight;
		viewDistance = cameraDistance * Math.max(1, 0.69 / camera.aspect);
		camera.updateProjectionMatrix();
		renderer.setSize(width, viewportHeight, false);
		for (const line of lineMaterials) line.resolution.set(width, viewportHeight);
		outlineCanvas.width = renderer.domElement.width;
		outlineCanvas.height = renderer.domElement.height;
		draw();
	}

	const observer = new ResizeObserver(resize);
	observer.observe(container);
	resize();

	return {
		render(source: Screen | undefined, pose: PhonePose, appearance: DeviceAppearance) {
			const nextSolid = THREE.MathUtils.clamp(appearance.solidOpacity, 0, 1);
			const nextOutline = THREE.MathUtils.clamp(appearance.outlineProgress, 0, 1);
			if (
				ready &&
				currentSource === source &&
				pivot.rotation.x === pose.pitch &&
				pivot.rotation.y === pose.angle &&
				pivot.rotation.z === pose.lean &&
				pullback === pose.pullback &&
				solidOpacity === nextSolid &&
				outlineProgress === nextOutline
			)
				return;

			if (currentSource !== source || !ready) {
				let texture = source ? textures.get(source) : undefined;
				if (source && !texture) {
					texture = new THREE.Texture(source);
					texture.flipY = false;
					texture.colorSpace = THREE.SRGBColorSpace;
					texture.needsUpdate = true;
					textures.set(source, texture);
				}
				if (Boolean(material.map) !== Boolean(texture)) material.needsUpdate = true;
				material.map = texture ?? null;
				material.color.set(texture ? 0xffffff : 0x202522);
				currentSource = source;
			}
			pivot.rotation.set(pose.pitch, pose.angle, pose.lean);
			pullback = pose.pullback;
			solidOpacity = nextSolid;
			outlineProgress = nextOutline;
			ready = true;
			draw();
		},
		destroy() {
			observer.disconnect();
			themeObserver.disconnect();
			textures.forEach((texture) => texture.dispose());
			lightMaterials.forEach((material) => material.dispose());
			material.dispose();
			outlineEdges.forEach(({ geometry }) => geometry.dispose());
			depthMaterial.dispose();
			lineMaterials.forEach((material) => material.dispose());
			outlineCanvas.remove();
			reflections?.dispose();
			renderer.dispose();
			renderer.domElement.remove();
		}
	};
}
