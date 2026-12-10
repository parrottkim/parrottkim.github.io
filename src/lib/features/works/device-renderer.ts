import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createPhoneOutline } from './device-outline';
import type { PhonePose } from './works-motion';

type Screen = HTMLCanvasElement | HTMLImageElement;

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
	pivot.add(phone);
	const scene = new THREE.Scene();
	scene.add(pivot, new THREE.HemisphereLight(0xf1f5ff, 0xa8a29a, 0.55));
	const key = new THREE.DirectionalLight(0xffffff, 2.2);
	key.position.set(-3, 4, 5);
	const rim = new THREE.DirectionalLight(0xffffff, 2.4);
	rim.position.set(4, 2, -2);
	scene.add(key, rim);

	const solidCanvas = document.createElement('canvas');
	const context = solidCanvas.getContext('2d');

	if (!context) return;

	const solidContext = context;

	solidCanvas.setAttribute('aria-hidden', 'true');
	solidCanvas.style.display = 'none';

	const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.domElement.setAttribute('aria-hidden', 'true');
	const outline = createPhoneOutline(phone, pivot);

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

	const lightMaterials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
	const clonedMaterials = new Map<THREE.Material, THREE.Material>();
	const surfaceMaterials = new Set<THREE.Material>();

	function trackMaterial<T extends THREE.Material>(material: T) {
		surfaceMaterials.add(material);
		return material;
	}

	function cloneMaterial(material: THREE.Material) {
		let owned = clonedMaterials.get(material);
		if (!owned) {
			owned = trackMaterial(material.clone());
			clonedMaterials.set(material, owned);
		}
		return owned;
	}
	const bodyParts: {
		mesh: THREE.Mesh;
		dark: THREE.MeshStandardMaterial;
		light: THREE.MeshStandardMaterial;
	}[] = [];
	phone.traverse((mesh) => {
		if (!(mesh instanceof THREE.Mesh) || mesh === screen) return;
		mesh.material = Array.isArray(mesh.material)
			? mesh.material.map(cloneMaterial)
			: cloneMaterial(mesh.material);
		if (!(mesh.material instanceof THREE.MeshStandardMaterial)) return;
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
			lightMaterials.set(dark, trackMaterial(light));
		}
		bodyParts.push({ mesh, dark, light });
	});

	const material = trackMaterial(
		new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
	);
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

	container.append(solidCanvas, renderer.domElement);

	function draw() {
		if (!ready || !width || !viewportHeight) return;

		camera.position.z = viewDistance * (1 + pullback);

		const showSolid = solidOpacity > 0;
		const showOutline = outlineProgress > 0 && solidOpacity < 1;
		const crossfade = showSolid && showOutline;

		solidCanvas.style.display = crossfade ? 'block' : 'none';
		renderer.domElement.style.opacity = showOutline ? '1' : String(solidOpacity);

		// Solid Pass
		outline.update(0, 1, camera);
		phone.visible = showSolid;

		if (showSolid) {
			renderer.render(scene, camera);

			if (crossfade) {
				solidContext.clearRect(0, 0, solidCanvas.width, solidCanvas.height);
				solidContext.drawImage(renderer.domElement, 0, 0);
				solidCanvas.style.opacity = String(solidOpacity);
			}
		}

		// Outline Pass
		if (showOutline) {
			phone.visible = false;
			outline.update(outlineProgress, solidOpacity, camera);
			renderer.render(scene, camera);
		} else if (!showSolid) {
			renderer.clear();
		}
	}

	const themeRoot = document.documentElement;
	function updateTheme() {
		const isDark = themeRoot.dataset.theme === 'dark';
		const theme = getComputedStyle(themeRoot);
		outline.setColors(
			theme.getPropertyValue('--primary').trim() || (isDark ? '#eeeeee' : '#202522')
		);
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
		solidCanvas.width = renderer.domElement.width;
		solidCanvas.height = renderer.domElement.height;
		draw();
	}

	const observer = new ResizeObserver(resize);
	observer.observe(container);
	resize();

	return {
		render(source: Screen | undefined, pose: PhonePose, opacity: number, outlineReveal: number) {
			const nextSolid = THREE.MathUtils.clamp(opacity, 0, 1);
			if (
				ready &&
				currentSource === source &&
				pivot.rotation.x === pose.pitch &&
				pivot.rotation.y === pose.angle &&
				pivot.rotation.z === pose.lean &&
				pullback === pose.pullback &&
				solidOpacity === nextSolid &&
				outlineProgress === outlineReveal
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
			outlineProgress = outlineReveal;
			ready = true;
			draw();
		},
		destroy() {
			observer.disconnect();
			themeObserver.disconnect();
			textures.forEach((texture) => texture.dispose());
			surfaceMaterials.forEach((material) => material.dispose());
			solidCanvas.remove();
			outline.dispose();
			reflections?.dispose();
			renderer.dispose();
			renderer.domElement.remove();
		}
	};
}
