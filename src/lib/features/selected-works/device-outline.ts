import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type OutlineBeat = { start: number; end: number; primary?: boolean; threshold?: number };

// Draw the major contours first; then the camera rings and smaller components.
// Front-side details are also complete by the time the model turns to the front.
const outlineBeats = new Map<string, OutlineBeat>([
	['frame_detail', { start: 0, end: 0.5, primary: true, threshold: 32 }],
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
			const ax = positions.getX(first),
				ay = positions.getY(first),
				az = positions.getZ(first);
			const bx = positions.getX(second),
				by = positions.getY(second),
				bz = positions.getZ(second);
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
	'left_upper_button_cap',
	'power_button_cap',
	'volume_lower_cap',
	'volume_upper_cap'
]);

export function createPhoneOutline(phone: THREE.Object3D, pivot: THREE.Group) {
	phone.updateWorldMatrix(true, true);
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

	phone.traverse((mesh) => {
		if (!(mesh instanceof THREE.Mesh)) return;
		if (depthMeshes.has(mesh.name)) {
			const source = new THREE.BufferGeometry().setAttribute(
				'position',
				mesh.geometry.getAttribute('position').clone()
			);
			if (mesh.geometry.index) source.setIndex(mesh.geometry.index.clone());
			const triangles = source.index ? source.toNonIndexed() : source;
			triangles.applyMatrix4(mesh.matrixWorld);
			sources.push(triangles);
			if (triangles !== source) source.dispose();
		}

		const beat = outlineBeats.get(mesh.name);
		if (!beat) return;
		const edges = new THREE.EdgesGeometry(mesh.geometry, beat.threshold ?? 25);
		edges.applyMatrix4(mesh.matrixWorld);
		const positions = orderEdgeSegments(edges);
		edges.dispose();
		if (!positions.length) return;

		const geometry = new LineSegmentsGeometry().setPositions(positions.slice());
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
		update(progress: number, solidOpacity: number) {
			group.visible = progress > 0 && solidOpacity < 1;
			if (!group.visible) return;
			primary.opacity = detail.opacity = 1 - solidOpacity;
			if (drawnProgress === progress) return;
			drawnProgress = progress;
			strokes.forEach((stroke) => revealStroke(stroke, progress));
		},
		setColors(stroke: string) {
			primary.color.set(stroke);
			detail.color.set(stroke);
		},
		dispose() {
			shellGeometry?.dispose();
			shellMaterial.dispose();
			primary.dispose();
			detail.dispose();
			strokes.forEach(({ geometry }) => geometry.dispose());
		}
	};
}
