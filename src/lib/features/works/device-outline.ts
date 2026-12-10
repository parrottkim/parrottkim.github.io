import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Contour = 'frame' | 'front' | 'back' | 'left' | 'right' | 'cylinder';
type OutlineBeat = {
	start: number;
	end: number;
	primary?: boolean;
	contour: Contour;
	base?: string;
};

// Intentional design contours, not every crease in the source mesh.
const outlineBeats = new Map<string, OutlineBeat>([
	['frame_detail', { start: 0, end: 0.5, primary: true, contour: 'frame' }],
	['screen', { start: 0.28, end: 0.7, contour: 'front' }],
	['rear_camera_island_surface', { start: 0.32, end: 0.65, primary: true, contour: 'back' }],
	[
		'rear_camera_left_part_006',
		{ start: 0.49, end: 0.78, contour: 'cylinder', base: 'rear_camera_left_part_001' }
	],
	[
		'rear_camera_upper_right_part_030',
		{ start: 0.56, end: 0.86, contour: 'cylinder', base: 'rear_camera_upper_right_part_024' }
	],
	[
		'rear_camera_lower_right_part_048',
		{ start: 0.63, end: 0.93, contour: 'cylinder', base: 'rear_camera_lower_right_part_052' }
	],
	['rear_flash_part_017', { start: 0.76, end: 0.94, contour: 'back' }],
	['front_sensor_surface_01', { start: 0.74, end: 0.94, contour: 'front' }],
	['front_sensor_surface_02', { start: 0.68, end: 0.92, contour: 'front' }],
	['left_upper_button_cap', { start: 0.55, end: 0.82, contour: 'left' }],
	['power_button_cap', { start: 0.55, end: 0.82, contour: 'right' }],
	['volume_lower_cap', { start: 0.67, end: 0.94, contour: 'left' }],
	['volume_upper_cap', { start: 0.61, end: 0.88, contour: 'left' }],
	['right_lower_control_outer', { start: 0.73, end: 1, contour: 'right' }]
]);

type Point2 = [number, number];

/** Closed convex perimeter of a selected, convex component in its face plane. */
function convexHull(points: Point2[]) {
	const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	if (sorted.length < 3) return sorted;
	const cross = (a: Point2, b: Point2, c: Point2) =>
		(b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	function half(input: Point2[]) {
		const result: Point2[] = [];
		for (const point of input) {
			while (
				result.length >= 2 &&
				cross(result[result.length - 2], result[result.length - 1], point) <= 0
			) {
				result.pop();
			}
			result.push(point);
		}
		return result;
	}
	return [...half(sorted).slice(0, -1), ...half([...sorted].reverse()).slice(0, -1)];
}

type Profile = { hull: Point2[]; min: number; max: number };

/** Measure the selected component in pivot space (XY face, Z thickness). */
function measureProfile(
	mesh: THREE.Mesh,
	matrix: THREE.Matrix4,
	side: boolean,
	bias: number
): Profile {
	const position = mesh.geometry.getAttribute('position');
	const point = new THREE.Vector3();
	const projected = new Map<string, Point2>();
	let min = Infinity;
	let max = -Infinity;
	for (let i = 0; i < position.count; i++) {
		point.fromBufferAttribute(position, i).applyMatrix4(matrix);
		const depth = side ? point.x : point.z;
		min = Math.min(min, depth);
		max = Math.max(max, depth);
		const uv: Point2 = side ? [point.y, point.z] : [point.x, point.y];
		projected.set(uv.map((v) => Math.round(v / (bias * 0.02))).join(':'), uv);
	}
	return { hull: convexHull([...projected.values()]), min, max };
}

function perimeter(hull: Point2[], depth: number, contour: Contour) {
	const side = contour === 'left' || contour === 'right';

	// Normalize the drawing direction in the visible face.
	const screenPoint = ([u, v]: Point2): Point2 => {
		if (side) {
			return [contour === 'left' ? v : -v, u];
		}

		return [contour === 'front' ? u : -u, v];
	};

	const ordered = [...hull];

	// Clockwise winding.
	const area = ordered.reduce((sum, point, index) => {
		const a = screenPoint(point);
		const b = screenPoint(ordered[(index + 1) % ordered.length]);

		return sum + a[0] * b[1] - b[0] * a[1];
	}, 0);

	if (area > 0) ordered.reverse();

	// Start at the upper-left, or 12 o'clock for cylinders.
	const points = ordered.map(screenPoint);
	const top = Math.max(...points.map((p) => p[1]));
	const bottom = Math.min(...points.map((p) => p[1]));
	const tolerance = (top - bottom) * 0.003;

	let start = 0;

	for (let i = 1; i < points.length; i++) {
		const [x, y] = points[i];
		const [sx, sy] = points[start];

		if (contour === 'cylinder') {
			if (y > sy) start = i;
		} else if (y >= top - tolerance && (sy < top - tolerance || x < sx)) {
			start = i;
		}
	}

	const path = [...ordered.slice(start), ...ordered.slice(0, start)];

	const positions: number[] = [];

	const append = ([u, v]: Point2) => {
		if (side) positions.push(depth, u, v);
		else positions.push(u, v, depth);
	};

	for (let i = 0; i < path.length; i++) {
		append(path[i]);
		append(path[(i + 1) % path.length]);
	}

	return new Float32Array(positions);
}

/** Closed simplified depth volume for a protruding camera barrel. */
function extrudedDepth(hull: Point2[], min: number, max: number) {
	const positions: number[] = [];
	const append = (p: Point2, z: number) => positions.push(p[0], p[1], z);
	for (let i = 1; i < hull.length - 1; i++) {
		append(hull[0], min);
		append(hull[i + 1], min);
		append(hull[i], min);
		append(hull[0], max);
		append(hull[i], max);
		append(hull[i + 1], max);
	}
	for (let i = 0; i < hull.length; i++) {
		const a = hull[i],
			b = hull[(i + 1) % hull.length];
		append(a, min);
		append(b, min);
		append(b, max);
		append(a, min);
		append(b, max);
		append(a, max);
	}
	return new THREE.BufferGeometry().setAttribute(
		'position',
		new THREE.Float32BufferAttribute(positions, 3)
	);
}

type SideStroke = {
	geometry: LineSegmentsGeometry;
	hull: Point2[];
	min: number;
	max: number;
	center: Point2;
	bias: number;
	beat: OutlineBeat;
};

/** Only the two view-dependent silhouette edges of a convex extrusion are drawn. */
function updateSideStroke(stroke: SideStroke, camera: THREE.Vector3, progress: number) {
	const { geometry, hull, min, max, center, bias, beat } = stroke;
	const amount = THREE.MathUtils.clamp((progress - beat.start) / (beat.end - beat.start), 0, 1);
	// Let the rims establish the shape before completing the thickness lines.
	const reveal = THREE.MathUtils.clamp((amount - 0.55) / 0.45, 0, 1);
	if (reveal === 0) {
		geometry.instanceCount = 0;
		return;
	}
	const facing = (i: number) => {
		const a = hull[i],
			b = hull[(i + 1) % hull.length];
		return (b[0] - a[0]) * (camera.y - a[1]) - (b[1] - a[1]) * (camera.x - a[0]) < 0;
	};
	const start = geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute;
	const end = geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute;
	let count = 0;
	let previous = facing(hull.length - 1);
	for (let i = 0; i < hull.length && count < 2; i++) {
		const current = facing(i);
		if (current !== previous) {
			const [x, y] = hull[i];
			const length = Math.hypot(x - center[0], y - center[1]);
			const offset = length > 0 ? bias / length : 0;
			const u = x + (x - center[0]) * offset;
			const v = y + (y - center[1]) * offset;
			start.setXYZ(count, u, v, min);
			end.setXYZ(count, u, v, THREE.MathUtils.lerp(min, max, reveal));
			count++;
		}
		previous = current;
	}
	geometry.instanceCount = count;
	if (count) {
		start.data.addUpdateRange(0, count * 6);
		start.data.needsUpdate = true;
	}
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
		end.data.addUpdateRange(offset + 3, 3);
		end.data.needsUpdate = true;
	}
	const amount = THREE.MathUtils.clamp((progress - beat.start) / (beat.end - beat.start), 0, 1);
	if (amount <= 0 || amount >= 1) {
		geometry.instanceCount = amount <= 0 ? 0 : count;
		return;
	}
	const target = distances[count] * amount;
	// Find the current segment by arc length, not number of vertices.
	let low = 0,
		high = count;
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
	end.data.addUpdateRange(offset + 3, 3);
	end.data.needsUpdate = true;
	geometry.instanceCount = low + 1;
}

// Merge the shell and backing panels into one opaque draw beneath the strokes.
const depthMeshes = new Set([
	'frame_detail',
	'device_inner',
	'back_panel_outer',
	'back_inner_panel',
	'display_bezel_outer',
	'display_inner_panel',
	'screen',
	'front_camera_cover',
	'rear_camera_island_surface',
	'rear_camera_left_part_011',
	'rear_camera_upper_right_part_028',
	'rear_camera_lower_right_part_047',
	'rear_camera_left_part_010',
	'rear_camera_upper_right_part_035',
	'rear_camera_lower_right_part_050',
	'rear_flash_part_017',
	'left_upper_button_cap',
	'power_button_cap',
	'volume_lower_cap',
	'volume_upper_cap',
	'right_lower_control_outer'
]);

export function createPhoneOutline(phone: THREE.Object3D, pivot: THREE.Group) {
	phone.updateWorldMatrix(true, true);
	const pivotInverse = pivot.matrixWorld.clone().invert();
	const height = new THREE.Box3().setFromObject(phone).getSize(new THREE.Vector3()).y;
	const bias = Math.max(height * 0.0006, 1e-8);
	const group = new THREE.Group();
	const shellMaterial = new THREE.MeshBasicMaterial({
		colorWrite: false,
		depthWrite: true,
		toneMapped: false,
		polygonOffset: true,
		polygonOffsetFactor: 1,
		polygonOffsetUnits: 1
	});
	const lineMaterial = (linewidth: number) =>
		new LineMaterial({ linewidth, transparent: true, depthWrite: false, toneMapped: false });
	const primary = lineMaterial(1.55);
	const detail = lineMaterial(1.05);
	const sources: THREE.BufferGeometry[] = [];
	const strokes: OutlineStroke[] = [];
	const sideStrokes: SideStroke[] = [];
	const cameraPosition = new THREE.Vector3();

	function addSideStroke(hull: Point2[], min: number, max: number, beat: OutlineBeat) {
		const geometry = new LineSegmentsGeometry().setPositions(new Float32Array(12));
		(geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data.setUsage(
			THREE.DynamicDrawUsage
		);
		geometry.instanceCount = 0;
		const line = new LineSegments2(geometry, beat.primary ? primary : detail);
		line.renderOrder = 2;
		line.frustumCulled = false;
		group.add(line);
		const center: Point2 = [0, 0];
		for (const [x, y] of hull) {
			center[0] += x / hull.length;
			center[1] += y / hull.length;
		}
		sideStrokes.push({ geometry, hull, min, max, center, bias, beat });
	}

	phone.traverse((mesh) => {
		if (!(mesh instanceof THREE.Mesh)) return;
		const matrix = new THREE.Matrix4().multiplyMatrices(pivotInverse, mesh.matrixWorld);
		if (depthMeshes.has(mesh.name)) {
			const source = new THREE.BufferGeometry().setAttribute(
				'position',
				mesh.geometry.getAttribute('position').clone()
			);
			if (mesh.geometry.index) source.setIndex(mesh.geometry.index.clone());
			const triangles = source.index ? source.toNonIndexed() : source;
			triangles.applyMatrix4(matrix);
			sources.push(triangles);
			if (triangles !== source) source.dispose();
		}

		const beat = outlineBeats.get(mesh.name);
		if (!beat) return;
		const side = beat.contour === 'left' || beat.contour === 'right';
		const { hull, min, max } = measureProfile(mesh, matrix, side, bias);
		if (hull.length < 3) return;
		let far = max;
		if (beat.contour === 'cylinder' && beat.base) {
			const base = phone.getObjectByName(beat.base);
			if (base instanceof THREE.Mesh) {
				const baseMatrix = new THREE.Matrix4().multiplyMatrices(pivotInverse, base.matrixWorld);
				far = Math.max(max, measureProfile(base, baseMatrix, false, bias).max);
			}
			// Keep the back rim occluded by the barrel when viewed from the front of it.
			sources.push(extrudedDepth(hull, min, far));
		}
		const thick = beat.contour === 'frame' || beat.contour === 'cylinder';
		const nearDepth = min - bias,
			farDepth = far + bias;
		const planes = thick
			? [nearDepth, farDepth]
			: [beat.contour === 'back' || beat.contour === 'left' ? nearDepth : farDepth];
		if (thick) addSideStroke(hull, nearDepth, farDepth, beat);
		for (const depth of planes) {
			const positions = perimeter(hull, depth, beat.contour);
			const geometry = new LineSegmentsGeometry().setPositions(positions.slice());
			(geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute).data.setUsage(
				THREE.DynamicDrawUsage
			);
			const distances = new Float64Array(positions.length / 6 + 1);
			for (let index = 1; index < distances.length; index++) {
				const offset = (index - 1) * 6;
				distances[index] =
					distances[index - 1] +
					Math.hypot(
						positions[offset + 3] - positions[offset],
						positions[offset + 4] - positions[offset + 1],
						positions[offset + 5] - positions[offset + 2]
					);
			}
			geometry.instanceCount = 0;
			const line = new LineSegments2(geometry, beat.primary ? primary : detail);
			line.renderOrder = 2;
			line.frustumCulled = false;
			group.add(line);
			strokes.push({ geometry, positions, distances, beat, partial: -1 });
		}
	});

	const shellGeometry = sources.length ? mergeGeometries(sources) : null;
	sources.forEach((geometry) => geometry.dispose());
	if (shellGeometry) {
		const shell = new THREE.Mesh(shellGeometry, shellMaterial);
		shell.renderOrder = -1;
		group.add(shell);
	}
	pivot.add(group);
	let drawnProgress = 0;

	return {
		update(progress: number, solidOpacity: number, camera: THREE.Camera) {
			group.visible = progress > 0 && solidOpacity < 1;
			if (!group.visible) return;
			primary.opacity = detail.opacity = 1 - solidOpacity;
			if (drawnProgress !== progress) {
				drawnProgress = progress;
				strokes.forEach((stroke) => revealStroke(stroke, progress));
			}
			// Re-evaluate the silhouette even when reveal progress is already 1.
			camera.getWorldPosition(cameraPosition);
			pivot.worldToLocal(cameraPosition);
			sideStrokes.forEach((stroke) => updateSideStroke(stroke, cameraPosition, progress));
		},
		setColors(stroke: string) {
			primary.color.set(stroke);
			detail.color.set(stroke);
		},
		dispose() {
			group.removeFromParent();
			shellGeometry?.dispose();
			shellMaterial.dispose();
			primary.dispose();
			detail.dispose();
			strokes.forEach(({ geometry }) => geometry.dispose());
			sideStrokes.forEach(({ geometry }) => geometry.dispose());
		}
	};
}
