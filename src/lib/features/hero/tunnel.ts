import * as THREE from 'three';

const STAR_COUNT = 900;
const STAR_COLOR_COUNT = 4;
const MIN_STAR_SPEED = 0.08;
const MAX_STAR_SPEED = 0.22;
const STAR_FADE_DURATION = 0.55;
type Star = {
	angle: number;
	lane: number;
	depth: number;
	transitionVisible: boolean;
	speed: number;
	width: number;
	colorIndex: number;
	age: number;
	active: boolean;
};

const random = THREE.MathUtils.randFloat;

export const tunnelBurst = { start: 0.28, end: 0.96 };

export function getTunnelBurst(exitProgress: number) {
	return THREE.MathUtils.smoothstep(exitProgress, tunnelBurst.start, tunnelBurst.end);
}

function resetStar(star: Star, initial = false) {
	star.angle = random(0, Math.PI * 2);
	star.lane = random(0.28, 1.15);
	// 깊이 대신 화면에 투영된 면적을 기준으로 별의 시작점을 고른다.
	const edgeFactor = Math.max(Math.abs(Math.cos(star.angle)), Math.abs(Math.sin(star.angle)));
	const radius = Math.sqrt(random(0.015, initial ? 1 : 0.7)) / edgeFactor;
	star.depth = Math.min(1, 1 / (0.72 + radius / (star.lane * 0.28)));
	star.transitionVisible = true;
	star.speed = random(MIN_STAR_SPEED, MAX_STAR_SPEED);
	star.width = random(0.0025, 0.0065);
	star.age = initial ? STAR_FADE_DURATION : 0;
	star.active = true;
}

export type TunnelMotion = 'normal' | 'entering' | 'leaving';
export type TunnelTransition = {
	zoom: number;
	tunnelProgress: number;
	exitProgress: number;
	backgroundOpacity: number;
	// Optional particle time scale during the added pre-burst video hold.
	approachRate?: number;
};

export function createTunnel(aspect: number) {
	const safeAspect = Math.max(1, aspect);

	const scene = new THREE.Scene();

	const camera = new THREE.OrthographicCamera(-safeAspect, safeAspect, 1, -1, 0.1, 10);

	camera.position.z = 1;

	const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

	// 확대 시 전체 화면을 고려한 렌더 타깃 해상도
	const targetWidth = Math.min(2560, Math.max(960, Math.ceil(window.innerWidth * pixelRatio)));

	const targetHeight = Math.max(1, Math.round(targetWidth / safeAspect));

	const target = new THREE.WebGLRenderTarget(targetWidth, targetHeight, {
		minFilter: THREE.LinearFilter,
		magFilter: THREE.LinearFilter,
		depthBuffer: false,
		stencilBuffer: false
	});

	const geometry = new THREE.PlaneGeometry(1, 1);
	const material = new THREE.ShaderMaterial({
		uniforms: {
			uOpacity: { value: 1 },
			uTransitionOpacity: { value: 1 },
			uTrailMix: { value: 0 },
			uBurst: { value: 0 },
			uCenterScale: { value: 1 },
			uLightMode: { value: 0 }
		},

		vertexShader: `
			varying vec2 vUv;
			varying vec3 vColor;
			varying vec2 vTunnelPosition;
			varying float vStretch;

			void main() {
				vUv = uv;
				vColor = instanceColor;
				vStretch = length(instanceMatrix[0].xyz) / max(length(instanceMatrix[1].xyz), 0.0001);

				vec4 tunnelPosition = instanceMatrix * vec4(position, 1.0);
				vTunnelPosition = tunnelPosition.xy;
				gl_Position = projectionMatrix * modelViewMatrix * tunnelPosition;
			}
		`,

		fragmentShader: `
      uniform float uOpacity;
      uniform float uTransitionOpacity;
      uniform float uTrailMix;
      uniform float uBurst;
      uniform float uCenterScale;
      uniform float uLightMode;

			varying vec2 vUv;
			varying vec3 vColor;
			varying vec2 vTunnelPosition;
			varying float vStretch;

			void main() {
				float stretch = max(1.0, vStretch);
				float headCenter = mix(0.5, 1.0 - 0.5 / stretch, uTrailMix);
				float pointRadius = length(vec2((vUv.x - headCenter) * stretch, vUv.y - 0.5));
				float core = 1.0 - smoothstep(
          mix(0.16, 0.26, uLightMode),
          mix(0.34, 0.40, uLightMode),
          pointRadius
        );

        float glow = 1.0 - smoothstep(0.20, 0.50, pointRadius);

        float point = mix(
          0.78 * core + 0.22 * glow,
          max(core, 0.25 * glow),
          uLightMode
        );

				// 둥근 머리 뒤로 폭과 밝기가 점차 줄어드는 꼬리.
				float along = smoothstep(0.0, headCenter, vUv.x);
				float tailWidth = mix(0.08, 0.38, along);
				float tailEdge = 1.0 - smoothstep(tailWidth * 0.25, tailWidth, abs(vUv.y - 0.5));
				float tail = along * along * tailEdge * (1.0 - smoothstep(headCenter, 1.0, vUv.x));
				float tailOpacity = mix(0.42, 0.7, sqrt(uBurst));
				float centerFade = smoothstep(0.035, 0.28, length(vTunnelPosition) / uCenterScale);
				float shape = max(point, tail * uTrailMix * tailOpacity);

				float alpha =
					shape *
					centerFade *
					uOpacity *
					uTransitionOpacity *
					mix(1.0, 1.18, uBurst);

				if (alpha < 0.01) discard;

				gl_FragColor = vec4(vColor, min(alpha, 1.0));
			}
		`,

		transparent: true,
		depthWrite: false,
		depthTest: false,
		toneMapped: false,
		blending: THREE.AdditiveBlending
	});

	const mesh = new THREE.InstancedMesh(geometry, material, STAR_COUNT);

	mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

	mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(STAR_COUNT * 3), 3);

	mesh.frustumCulled = false;
	scene.add(mesh);

	const stars = Array.from({ length: STAR_COUNT }, () => {
		const star: Star = {
			angle: 0,
			lane: 0,
			depth: 1,
			transitionVisible: true,
			speed: 0,
			width: 0,
			colorIndex: Math.floor(Math.random() * STAR_COLOR_COUNT),
			age: 0,
			active: true
		};

		resetStar(star, true);
		return star;
	});

	const dummy = new THREE.Object3D();
	const color = new THREE.Color();
	const backgroundColor = new THREE.Color();
	const previousClearColor = new THREE.Color();

	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	let previousTime = performance.now();
	let currentTheme: boolean | undefined;
	let currentMotion: TunnelMotion = 'normal';

	// 기존 방사형 원근 투영
	function projectRadius(star: Star) {
		return star.lane * (1 / star.depth - 0.72) * 0.28;
	}

	function updateTheme(isDark: boolean) {
		currentTheme = isDark;

		const styles = getComputedStyle(document.documentElement);

		const readColor = (name: string, fallback: string) =>
			styles.getPropertyValue(name).trim() || fallback;

		const palette = Array.from({ length: STAR_COLOR_COUNT }, (_, index) =>
			readColor(`--hero-tunnel-star-${index + 1}`, '#ffffff')
		);

		const opacity = Number.parseFloat(styles.getPropertyValue('--hero-tunnel-opacity'));

		backgroundColor.set(readColor('--hero-tunnel-background', '#000000'));

		material.blending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending;
		material.uniforms.uLightMode.value = isDark ? 0 : 1;
		material.uniforms.uOpacity.value = Number.isFinite(opacity) ? opacity : 1;

		for (let i = 0; i < stars.length; i++) {
			mesh.setColorAt(i, color.set(palette[stars[i].colorIndex]));
		}

		if (mesh.instanceColor) {
			mesh.instanceColor.needsUpdate = true;
		}
	}

	function hideStar(index: number) {
		dummy.position.set(0, 0, 0);
		dummy.scale.set(0, 0, 0);
		dummy.updateMatrix();

		mesh.setMatrixAt(index, dummy.matrix);
	}

	function updateStars(
		delta: number,
		baseSpeedMultiplier: number,
		motion: TunnelMotion,
		trailMix: number,
		exitProgress: number,
		firstPass: number,
		burst: number
	) {
		const isEntering = motion === 'entering';
		const maxTrailStretch = THREE.MathUtils.lerp(3.8, 9.5, Math.sqrt(burst));
		const radiusScale = 1 + 0.48 * burst;
		const outsideLimit = 1.25 + 0.35 * burst;
		const exitSweep = isEntering ? THREE.MathUtils.smoothstep(exitProgress, 0.18, 1) ** 2 : 0;

		for (let i = 0; i < stars.length; i++) {
			const star = stars[i];

			if (isEntering && (!star.transitionVisible || !star.active)) {
				hideStar(i);
				continue;
			}

			if (!isEntering && !star.active) {
				resetStar(star, true);
			}

			const speedRatio = (star.speed - MIN_STAR_SPEED) / (MAX_STAR_SPEED - MIN_STAR_SPEED);
			const baseSpeed = star.speed * baseSpeedMultiplier;
			const idleSpeed = baseSpeed * 2.8 * star.depth * star.depth;
			let speed = idleSpeed;
			if (isEntering) {
				// 빠른 별이 먼저 빠져나가고, 후반에는 느린 별의 가속 폭이 더 커진다.
				const exitSpeed = THREE.MathUtils.lerp(0.85, 1.44, speedRatio);
				const approachSpeed = idleSpeed + baseSpeed * firstPass * 0.65;
				speed = THREE.MathUtils.lerp(approachSpeed, exitSpeed, burst);
			}
			star.depth -= speed * delta;
			star.age = Math.min(STAR_FADE_DURATION, star.age + delta);

			// 카메라에 가까워진 별 처리
			if (star.depth <= 0.04) {
				if (!isEntering) {
					resetStar(star);
				} else {
					star.depth = 0.04;
					star.active = false;
					hideStar(i);
					continue;
				}
			}

			// 진입 끝에는 남은 별을 꼬리까지 화면 바깥으로 밀어낸다.
			const cos = Math.cos(star.angle);
			const sin = Math.sin(star.angle);
			const edgeFactor = Math.max(Math.abs(cos), Math.abs(sin));
			const exitRadius = (outsideLimit + 0.02) / edgeFactor;
			const radius = projectRadius(star) * radiusScale + exitRadius * exitSweep;
			const x = cos * radius * safeAspect;
			const y = sin * radius;
			const outside = radius * edgeFactor > outsideLimit;

			if (outside) {
				if (!isEntering) {
					resetStar(star);
				} else {
					star.active = false;
				}

				hideStar(i);
				continue;
			}

			const appear = THREE.MathUtils.smoothstep(star.age, 0, STAR_FADE_DURATION);

			if (appear <= 0.001) {
				star.active = true;
				hideStar(i);
				continue;
			}

			star.active = true;

			const direction = Math.atan2(y, x);
			const thickness = THREE.MathUtils.clamp(star.width / star.depth, 0.005, 0.035);
			const pointSize = thickness * Math.sqrt(appear);
			let length = pointSize;

			if (trailMix > 0) {
				// 확대 중에는 빠른 별이 짧게 스치고 느린 별의 꼬리가 길게 남는다.
				const trailProjection = (0.15 * radiusScale) / (star.depth * star.depth);
				const trailScale = THREE.MathUtils.lerp(1, 0.35, speedRatio);
				const stretchLimit = maxTrailStretch * THREE.MathUtils.lerp(1, 0.7, speedRatio);
				const averageSpeed = (MIN_STAR_SPEED + MAX_STAR_SPEED) / 2;
				const zoomLength = averageSpeed * (speed / star.speed) * trailProjection;
				const trailLength = THREE.MathUtils.clamp(
					zoomLength * trailScale * appear,
					pointSize,
					pointSize * stretchLimit
				);

				length = THREE.MathUtils.lerp(pointSize, trailLength, trailMix);
			}

			const trailOffset = 0.38 * burst * length;

			dummy.position.set(
				x - Math.cos(direction) * trailOffset,
				y - Math.sin(direction) * trailOffset,
				0
			);
			dummy.rotation.set(0, 0, direction);

			dummy.scale.set(length, pointSize, 1);

			dummy.updateMatrix();

			mesh.setMatrixAt(i, dummy.matrix);
		}

		mesh.instanceMatrix.needsUpdate = true;
	}

	function render(
		renderer: THREE.WebGLRenderer,
		baseSpeedMultiplier: number,
		motion: TunnelMotion,
		{ zoom, tunnelProgress, exitProgress, backgroundOpacity, approachRate = 1 }: TunnelTransition
	) {
		const now = performance.now();

		const delta = Math.min((now - previousTime) / 1000, 0.05);

		previousTime = now;

		const isDark = document.documentElement.dataset.theme === 'dark';

		if (isDark !== currentTheme) {
			updateTheme(isDark);
		}

		// 진입 및 복귀 상태 전환
		if (motion !== currentMotion) {
			if (motion === 'entering') {
				for (const star of stars) {
					// 진입 시작 시 표시된 별만 유지
					star.transitionVisible = star.active && star.age > 0.04;
				}
			} else if (motion === 'leaving') {
				for (const star of stars) {
					resetStar(star, true);
				}
			}

			currentMotion = motion;
		}

		const returnOpacity =
			motion === 'leaving' ? THREE.MathUtils.smoothstep(1 - zoom, 0.08, 0.75) : 1;
		material.uniforms.uTransitionOpacity.value = returnOpacity;

		const firstPass = THREE.MathUtils.smoothstep(tunnelProgress, 0.08, 0.46);
		const burstProgress = getTunnelBurst(exitProgress);
		const centerGrowth = 0.4 * firstPass + 0.6 * burstProgress;
		material.uniforms.uCenterScale.value = THREE.MathUtils.lerp(1, 4.5, centerGrowth);

		const burst = motion === 'entering' ? burstProgress : 0;
		const trailMix =
			motion === 'entering'
				? 0.45 * THREE.MathUtils.smoothstep(tunnelProgress, 0.14, 0.65) + 0.55 * Math.sqrt(burst)
				: 0;
		material.uniforms.uTrailMix.value = trailMix;
		material.uniforms.uBurst.value = burst;
		// Keep enough existing stars for the burst while the video and mask settle.
		// At exitStart the original particle integration rate is restored to 1.
		const particleDelta =
			motion === 'entering' ? delta * THREE.MathUtils.clamp(approachRate, 0, 1) : delta;
		updateStars(
			reducedMotion ? 0 : particleDelta,
			baseSpeedMultiplier,
			motion,
			trailMix,
			exitProgress,
			firstPass,
			burst
		);

		// 오프스크린 렌더링
		const previousTarget = renderer.getRenderTarget();
		renderer.getClearColor(previousClearColor);
		const previousClearAlpha = renderer.getClearAlpha();

		renderer.setRenderTarget(target);
		try {
			renderer.setClearColor(backgroundColor, backgroundOpacity);
			renderer.render(scene, camera);
		} finally {
			renderer.setRenderTarget(previousTarget);
			renderer.setClearColor(previousClearColor, previousClearAlpha);
		}
	}

	function dispose() {
		geometry.dispose();
		material.dispose();
		target.dispose();
	}

	updateTheme(document.documentElement.dataset.theme === 'dark');

	updateStars(0, 1, 'normal', 0, 0, 0, 0);

	return {
		texture: target.texture,
		updateTheme,
		render,
		dispose
	};
}
