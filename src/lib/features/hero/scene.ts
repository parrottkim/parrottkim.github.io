import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createTunnel, type TunnelMotion, type TunnelTransition } from './tunnel';

type HeroSceneOptions = {
	model: GLTF;
	canvas: HTMLDivElement;
};

type ScreenPose = {
	center: THREE.Vector3;
	normal: THREE.Vector3;
	up: THREE.Vector3;
	width: number;
	height: number;
	initialNDC: THREE.Vector3;
};

const MOBILE_VIEW_MIN_WIDTH = 360;
const MOBILE_VIEW_MAX_WIDTH = 768;
const MOBILE_VIEW_MIN_ZOOM = 0.64;
const TUNNEL_SCREEN_LAYER = 1;

function prepareStudioEnvironment(texture: THREE.DataTexture) {
	const source = texture.image.data as Float32Array;
	const pixels = new Uint16Array(source.length);
	const neutralize = 0.8;
	const opaque = THREE.DataUtils.toHalfFloat(1);

	for (let i = 0; i < source.length; i += 4) {
		const r = source[i];
		const g = source[i + 1];
		const b = source[i + 2];
		const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;

		pixels[i] = THREE.DataUtils.toHalfFloat(THREE.MathUtils.lerp(r, luminance, neutralize));
		pixels[i + 1] = THREE.DataUtils.toHalfFloat(THREE.MathUtils.lerp(g, luminance, neutralize));
		pixels[i + 2] = THREE.DataUtils.toHalfFloat(THREE.MathUtils.lerp(b, luminance, neutralize));
		pixels[i + 3] = opaque;
	}

	// WebGL2 can linearly filter RGBA16F without OES_texture_float_linear.
	texture.image.data = pixels;
	texture.type = THREE.HalfFloatType;
	texture.mapping = THREE.EquirectangularReflectionMapping;
	texture.needsUpdate = true;
}

/** Build an affine UV-to-local plane mapping from an actual nondegenerate screen triangle. */
function getScreenUVMatrix(geometry: THREE.BufferGeometry) {
	const uv = geometry.getAttribute('uv');
	const pos = geometry.getAttribute('position');
	if (!uv || !pos) return null;
	const index = geometry.getIndex();
	const count = index?.count ?? pos.count;
	let best = 0;
	let chosen: [number, number, number] | undefined;
	for (let i = 0; i + 2 < count; i += 3) {
		const a = index ? index.getX(i) : i;
		const b = index ? index.getX(i + 1) : i + 1;
		const c = index ? index.getX(i + 2) : i + 2;
		const det =
			(uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) -
			(uv.getX(c) - uv.getX(a)) * (uv.getY(b) - uv.getY(a));
		if (Math.abs(det) > best) {
			best = Math.abs(det);
			chosen = [a, b, c];
		}
	}
	if (!chosen || best < 1e-6) return null;
	const [a, b, c] = chosen;
	const p = new THREE.Vector3(pos.getX(a), pos.getY(a), pos.getZ(a));
	const pb = new THREE.Vector3(pos.getX(b), pos.getY(b), pos.getZ(b)).sub(p);
	const pc = new THREE.Vector3(pos.getX(c), pos.getY(c), pos.getZ(c)).sub(p);
	const ub = uv.getX(b) - uv.getX(a),
		vb = uv.getY(b) - uv.getY(a);
	const uc = uv.getX(c) - uv.getX(a),
		vc = uv.getY(c) - uv.getY(a);
	const det = ub * vc - uc * vb;
	const du = pb
		.clone()
		.multiplyScalar(vc)
		.addScaledVector(pc, -vb)
		.multiplyScalar(1 / det);
	const dv = pc
		.clone()
		.multiplyScalar(ub)
		.addScaledVector(pb, -uc)
		.multiplyScalar(1 / det);
	const origin = p.clone().addScaledVector(du, -uv.getX(a)).addScaledVector(dv, -uv.getY(a));
	return new THREE.Matrix4()
		.makeBasis(du, dv, new THREE.Vector3().crossVectors(du, dv))
		.setPosition(origin);
}

export function createHeroScene({ model, canvas }: HeroSceneOptions) {
	let disposed = false;

	const scene = new THREE.Scene();
	const macbook = model.scene.clone(true);
	const lid = macbook.getObjectByName('tops');
	const lidHinge = macbook.getObjectByName('tops_rotation');

	// 프레임 0에서 상판 하단이 하판 상단과 약 0.455mm 겹친다.
	// 약 0.5mm의 실제 간격을 확보해 sub-pixel 점선처럼 보이는 이음새를 방지한다.
	if (lid) lid.position.y += 0.00095;

	const screenSurface = macbook.getObjectByName('screen') as THREE.Mesh | undefined;
	const modelMaterials = new Set<THREE.Material>();

	macbook.traverse((object) => {
		if (!(object instanceof THREE.Mesh)) return;

		const polishMaterial = (source: THREE.Material) => {
			const material = source.clone();

			if (material instanceof THREE.MeshStandardMaterial) {
				// 원본 GLB의 emissiveStrength 2.5는 스튜디오 조명과 중복되어 표면을 띄운다.
				material.emissiveIntensity = 0;
				// 상판 앞쪽의 스캔 노멀 노이즈는 닫힌 이음새를 점선처럼 만든다.
				if (object.name === 'tops_mesh') {
					material.normalMap = null;
					material.normalScale.set(0, 0);
				} else {
					material.normalScale.multiplyScalar(0.55);
				}
				// 닫힌 상태에서 상판 안쪽 backface가 흰 반사선으로 노출되지 않게 한다.
				material.side = THREE.FrontSide;
			}

			modelMaterials.add(material);
			return material;
		};

		object.material = Array.isArray(object.material)
			? object.material.map(polishMaterial)
			: polishMaterial(object.material);
	});

	// 밝은 배경이 상·하판 사이로 비치지 않도록 실제 맥북의 검은 가스켓을 재현한다.
	const seamGeometry = new THREE.BoxGeometry(0.381, 0.0005, 0.001);
	const seamMaterial = new THREE.MeshBasicMaterial({
		color: 0x0b0c0e,
		toneMapped: false
	});
	const seam = new THREE.Mesh(seamGeometry, seamMaterial);
	seam.name = 'lid_seam_gasket';
	seam.position.set(0, 0.00434, 0.27855);
	seam.renderOrder = 1;
	lidHinge?.add(seam);

	const box = new THREE.Box3().setFromObject(macbook);
	const size = box.getSize(new THREE.Vector3());
	const center = box.getCenter(new THREE.Vector3());
	const modelSize = Math.max(size.x, size.y, size.z);

	const pivot = new THREE.Group();
	pivot.position.copy(center);
	macbook.position.sub(center);
	pivot.add(macbook);
	scene.add(pivot);

	const camera = new THREE.PerspectiveCamera(25, 1, 0.1, 100);
	camera.position.set(center.x, center.y + size.y * 0.3, center.z + modelSize * 4);
	camera.lookAt(center);
	camera.translateY(size.y * 9);

	const initialCameraPosition = camera.position.clone();
	const initialCameraQuaternion = camera.quaternion.clone();

	const lightDistance = modelSize * 2;
	const hemisphereLight = new THREE.HemisphereLight(0xf4f7ff, 0x20242b, 0.55);

	const keyLight = new THREE.RectAreaLight(0xffffff, 3.2, modelSize * 3.5, modelSize * 3.5);
	keyLight.position.set(
		center.x - lightDistance * 0.7,
		center.y + lightDistance,
		center.z + lightDistance
	);
	keyLight.lookAt(center);

	const fillLight = new THREE.RectAreaLight(0xcfe0ff, 1.35, modelSize * 3, modelSize * 3);
	fillLight.position.set(
		center.x + lightDistance,
		center.y + lightDistance * 0.35,
		center.z + lightDistance * 0.5
	);
	fillLight.lookAt(center);

	const rimLight = new THREE.RectAreaLight(0xffead8, 1.8, modelSize * 2.5, modelSize * 2.5);
	rimLight.position.set(center.x, center.y + lightDistance * 0.7, center.z - lightDistance);
	rimLight.lookAt(center);

	scene.add(hemisphereLight, keyLight, fillLight, rimLight);

	const shadowCanvas = document.createElement('canvas');
	shadowCanvas.width = 256;
	shadowCanvas.height = 256;

	const shadowContext = shadowCanvas.getContext('2d');
	if (shadowContext) {
		const gradient = shadowContext.createRadialGradient(128, 128, 8, 128, 128, 124);
		gradient.addColorStop(0, 'rgba(0, 0, 0, 0.46)');
		gradient.addColorStop(0.45, 'rgba(0, 0, 0, 0.2)');
		gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
		shadowContext.fillStyle = gradient;
		shadowContext.fillRect(0, 0, 256, 256);
	}

	const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
	const shadowGeometry = new THREE.PlaneGeometry(modelSize * 2.2, modelSize * 1.25);
	const shadowMaterial = new THREE.MeshBasicMaterial({
		map: shadowTexture,
		transparent: true,
		opacity: 0.72,
		depthWrite: false,
		toneMapped: false
	});
	const contactShadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
	contactShadow.position.set(0, box.min.y - center.y - modelSize * 0.015, 0);
	contactShadow.rotation.x = -Math.PI / 2;
	contactShadow.renderOrder = -1;
	pivot.add(contactShadow);

	const renderer = new THREE.WebGLRenderer({
		antialias: true,
		alpha: true
	});
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.toneMappingExposure = 1;
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	canvas.appendChild(renderer.domElement);

	let screenMaterial: THREE.MeshBasicMaterial | undefined;
	let tunnel: ReturnType<typeof createTunnel> | undefined;
	const screenUVMatrix = screenSurface ? getScreenUVMatrix(screenSurface.geometry) : null;
	const screenProjection = new THREE.Matrix4();

	if (screenSurface) {
		const geometry = screenSurface.geometry;
		if (!geometry.boundingBox) geometry.computeBoundingBox();

		const bounds = geometry.boundingBox;
		if (bounds) {
			const screenAspect = (bounds.max.x - bounds.min.x) / (bounds.max.z - bounds.min.z);
			tunnel = createTunnel(screenAspect);

			// GLB 화면 UV의 좌우 방향을 렌더 타깃 텍스처에서 바로잡는다.
			tunnel.texture.offset.set(1, 0);
			tunnel.texture.repeat.set(-1, 1);
			tunnel.texture.needsUpdate = true;

			screenMaterial = new THREE.MeshBasicMaterial({
				color: 0x030504,
				toneMapped: false,
				transparent: true,
				side: THREE.FrontSide
			});
			screenMaterial.onBeforeCompile = (shader) => {
				// 렌더 타깃의 premultiplied RGB를 색 공간 변환 전 원래 색으로 되돌린다.
				shader.fragmentShader = shader.fragmentShader.replace(
					'#include <map_fragment>',
					`#include <map_fragment>
						#ifdef USE_MAP
							diffuseColor.rgb /= max(diffuseColor.a, 0.0001);
						#endif`
				);
			};
			screenSurface.layers.enable(TUNNEL_SCREEN_LAYER);

			const previousMaterial = screenSurface.material;
			const previousMaterials = Array.isArray(previousMaterial)
				? previousMaterial
				: [previousMaterial];

			for (const material of previousMaterials) {
				modelMaterials.delete(material);
				material.dispose();
			}

			screenSurface.material = screenMaterial;
		}
	}

	function setScreenActive(active: boolean) {
		if (!screenMaterial || !tunnel) return;

		screenMaterial.map = active ? tunnel.texture : null;
		screenMaterial.color.set(active ? 0xffffff : 0x030504);
		screenMaterial.needsUpdate = true;
	}

	function updateTheme() {
		const isDark = document.documentElement.dataset.theme === 'dark';

		tunnel?.updateTheme(isDark);
		renderer.toneMappingExposure = isDark ? 0.82 : 1;
		hemisphereLight.intensity = isDark ? 0.18 : 0.45;
		keyLight.intensity = isDark ? 1.35 : 2.6;
		fillLight.intensity = isDark ? 0.35 : 1;
		rimLight.intensity = isDark ? 0.65 : 1.35;
		scene.environmentIntensity = isDark ? 0.3 : 0.62;
		shadowMaterial.opacity = isDark ? 0.95 : 0.6;

		for (const material of modelMaterials) {
			if (material instanceof THREE.MeshStandardMaterial) {
				material.envMapIntensity = isDark ? 0.38 : 0.72;
			}
		}
	}

	updateTheme();
	const themeObserver = new MutationObserver(updateTheme);
	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-theme']
	});

	let hdrTexture: THREE.DataTexture | undefined;

	new HDRLoader().setDataType(THREE.FloatType).load(
		'/hdri/studio_small_03_1k.hdr',
		(texture) => {
			if (disposed) {
				texture.dispose();
				return;
			}

			prepareStudioEnvironment(texture);
			hdrTexture = texture;
			scene.environment = texture;
			scene.environmentRotation.set(0, Math.PI, THREE.MathUtils.degToRad(15));
			updateTheme();
		},
		undefined,
		(error) => {
			console.warn('[Hero] HDRI 로딩 실패', error);
		}
	);

	const mixer = new THREE.AnimationMixer(macbook);
	const clip = model.animations.find((animation) => animation.name === 'tops_open_0_to_110');
	const action = clip ? mixer.clipAction(clip) : null;

	if (action) {
		action.setLoop(THREE.LoopOnce, 1);
		action.clampWhenFinished = true;
		action.play();
	}

	function setLidProgress(progress: number) {
		if (!action || !clip) return;

		lidProgress = THREE.MathUtils.clamp(progress, 0, 1);
		action.time = lidProgress * Math.max(0, clip.duration - 0.00001);
		mixer.update(0);
	}

	let lidProgress = 1;
	let tunnelMotion: TunnelMotion = 'normal';
	let tunnelTransition: TunnelTransition = {
		zoom: 0,
		tunnelProgress: 0,
		exitProgress: 0,
		backgroundOpacity: 1
	};
	let screenPose: ScreenPose | null = null;

	function measureScreenPose(): ScreenPose | null {
		if (!screenSurface) return null;

		pivot.updateMatrixWorld(true);

		const geometry = screenSurface.geometry;
		if (!geometry.boundingBox) {
			geometry.computeBoundingBox();
		}

		const bounds = geometry.boundingBox;
		if (!bounds) return null;

		const localCenter = bounds.getCenter(new THREE.Vector3());
		const screenCenter = screenSurface.localToWorld(localCenter.clone());
		const localWidth = bounds.max.x - bounds.min.x;
		const localHeight = bounds.max.z - bounds.min.z;
		const worldScale = screenSurface.getWorldScale(new THREE.Vector3());
		const width = localWidth * Math.abs(worldScale.x);
		const height = localHeight * Math.abs(worldScale.z);

		if (width <= 0 || height <= 0) return null;

		// 현재 GLB의 화면은 로컬 XZ 평면이다.
		const up = new THREE.Vector3(0, 0, 1).transformDirection(screenSurface.matrixWorld);
		const normal = new THREE.Vector3(0, -1, 0).transformDirection(screenSurface.matrixWorld);
		const toCamera = initialCameraPosition.clone().sub(screenCenter);

		if (normal.dot(toCamera) < 0) {
			normal.negate();
		}

		camera.position.copy(initialCameraPosition);
		camera.quaternion.copy(initialCameraQuaternion);
		camera.updateMatrixWorld(true);

		return {
			center: screenCenter,
			normal,
			up,
			width,
			height,
			initialNDC: screenCenter.clone().project(camera)
		};
	}

	function updateTransition(state: TunnelTransition, motion: TunnelMotion) {
		const { zoom, backgroundOpacity } = state;
		tunnelTransition = state;
		tunnelMotion = motion;
		// 화면이 뷰포트를 채운 후에는 투명한 화면 뒤로 노트북 상판이 비치지 않게 한다.
		camera.layers.set(
			screenMaterial?.map && zoom >= 1 && backgroundOpacity < 1 ? TUNNEL_SCREEN_LAYER : 0
		);
		camera.position.copy(initialCameraPosition);
		camera.quaternion.copy(initialCameraQuaternion);
		camera.updateMatrixWorld(true);

		if (zoom <= 0) return;

		screenPose ??= measureScreenPose();
		if (!screenPose) return;

		const pose = screenPose;
		const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / camera.zoom;
		const heightDistance = pose.height / (2 * tanHalfFov);
		const widthDistance = pose.width / (2 * tanHalfFov * camera.aspect);
		const coverDistance =
			Math.min(
				heightDistance / (1 + Math.abs(pose.initialNDC.y)),
				widthDistance / (1 + Math.abs(pose.initialNDC.x))
			) * 0.85;
		const distance = Math.max(camera.near * 2, coverDistance);
		const targetPosition = pose.center.clone().addScaledVector(pose.normal, distance);
		const targetRotation = new THREE.Quaternion().setFromRotationMatrix(
			new THREE.Matrix4().lookAt(targetPosition, pose.center, pose.up)
		);

		camera.position.lerp(targetPosition, zoom);
		camera.quaternion.slerp(targetRotation, zoom);

		const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
		const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
		const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
		const toScreen = pose.center.clone().sub(camera.position);
		const depth = toScreen.dot(forward);

		if (depth > camera.near) {
			const offsetX = toScreen.dot(right) - depth * tanHalfFov * camera.aspect * pose.initialNDC.x;
			const offsetY = toScreen.dot(up) - depth * tanHalfFov * pose.initialNDC.y;

			camera.position.addScaledVector(right, offsetX);
			camera.position.addScaledVector(up, offsetY);
		}

		camera.updateMatrixWorld(true);
	}

	function resize() {
		const width = canvas.clientWidth;
		const height = canvas.clientHeight;
		if (!width || !height) return false;

		camera.aspect = width / height;
		camera.zoom = THREE.MathUtils.lerp(
			MOBILE_VIEW_MIN_ZOOM,
			1,
			THREE.MathUtils.smoothstep(width, MOBILE_VIEW_MIN_WIDTH, MOBILE_VIEW_MAX_WIDTH)
		);
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
		screenPose = null;
		return true;
	}

	function render() {
		if (screenMaterial?.map) {
			const baseSpeedMultiplier = 0.65 + lidProgress * 0.35;
			if (
				tunnel &&
				screenSurface &&
				screenUVMatrix &&
				tunnelTransition.zoom >= 1 &&
				tunnelTransition.backgroundOpacity < 0.999
			) {
				screenSurface.updateWorldMatrix(true, false);
				camera.updateMatrixWorld(true);
				screenProjection
					.copy(camera.projectionMatrix)
					.multiply(camera.matrixWorldInverse)
					.multiply(screenSurface.matrixWorld)
					.multiply(screenUVMatrix);
				tunnel.setScreenProjection(screenProjection);
			} else tunnel?.setScreenProjection(null);
			tunnel?.render(renderer, baseSpeedMultiplier, tunnelMotion, tunnelTransition);
		}
		renderer.render(scene, camera);
	}

	function dispose() {
		disposed = true;
		themeObserver.disconnect();
		screenMaterial?.dispose();
		tunnel?.dispose();
		for (const material of modelMaterials) material.dispose();
		seamGeometry.dispose();
		seamMaterial.dispose();
		shadowGeometry.dispose();
		shadowMaterial.dispose();
		shadowTexture.dispose();
		mixer.stopAllAction();
		hdrTexture?.dispose();
		renderer.dispose();
		renderer.domElement.remove();
	}

	setLidProgress(1);

	return {
		pivot,
		setLidProgress,
		setScreenActive,
		updateTransition,
		resize,
		render,
		dispose
	};
}
