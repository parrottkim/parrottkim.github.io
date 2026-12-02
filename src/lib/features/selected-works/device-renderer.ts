import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { PhonePose } from './projects';

type Screen = HTMLCanvasElement | HTMLImageElement;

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
	pivot.add(phone);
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

	container.append(renderer.domElement);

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

	function draw() {
		if (!ready || !width || !viewportHeight) return;
		camera.position.z = viewDistance * (1 + pullback);
		renderer.render(scene, camera);
	}

	function resize() {
		if (width === container.clientWidth && viewportHeight === container.clientHeight) return;
		width = container.clientWidth;
		viewportHeight = container.clientHeight;
		if (!width || !viewportHeight) return;
		camera.aspect = width / viewportHeight;
		viewDistance = cameraDistance * Math.max(1, 0.69 / camera.aspect);
		camera.updateProjectionMatrix();
		renderer.setSize(width, viewportHeight, false);
		draw();
	}

	const observer = new ResizeObserver(resize);
	observer.observe(container);
	resize();

	return {
		render(source: Screen, pose: PhonePose) {
			let texture = textures.get(source);
			if (!texture) {
				texture = new THREE.Texture(source);
				texture.flipY = false;
				texture.colorSpace = THREE.SRGBColorSpace;
				texture.needsUpdate = true;
				textures.set(source, texture);
			}
			if (
				ready &&
				material.map === texture &&
				pivot.rotation.x === pose.pitch &&
				pivot.rotation.y === pose.angle &&
				pivot.rotation.z === pose.lean &&
				pullback === pose.pullback
			)
				return;
			if (!material.map) material.needsUpdate = true;
			material.map = texture;
			pivot.rotation.set(pose.pitch, pose.angle, pose.lean);
			pullback = pose.pullback;
			ready = true;
			draw();
		},
		destroy() {
			observer.disconnect();
			textures.forEach((texture) => texture.dispose());
			material.dispose();
			reflections?.dispose();
			renderer.dispose();
			renderer.domElement.remove();
		}
	};
}
