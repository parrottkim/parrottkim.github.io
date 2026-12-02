import * as THREE from 'three';

const STAR_COUNT = 900;
const STAR_COLOR_COUNT = 4;
const MIN_STAR_SPEED = 0.08;
const MAX_STAR_SPEED = 0.22;
const STAR_FADE_DURATION = 0.55;
const CONTRAST_SAMPLE_SIZE = 128;
const CONTRAST_SAMPLE_INTERVAL = 1000 / 20;
const DARK_CONTRAST_COLOR = '#073224';
const LIGHT_CONTRAST_COLOR = '#e0f9e5';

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

function random(min: number, max: number) {
	return min + Math.random() * (max - min);
}

function smoothstep(start: number, end: number, value: number) {
	const t = THREE.MathUtils.clamp((value - start) / (end - start), 0, 1);

	return t * t * (3 - 2 * t);
}

export function getTunnelBurst(exitProgress: number) {
	return smoothstep(0.28, 0.96, exitProgress);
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

/** Sample only during the video overlap. Reuse the existing video and peripheral blur. */
function createVideoContrast() {
	const sample = document.createElement('canvas');
	const overlay = document.createElement('canvas');
	const ctx = sample.getContext('2d');
	const overlayCtx = overlay.getContext('2d');
	sample.width = sample.height = 1;
	const texture = new THREE.CanvasTexture(sample);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.minFilter = texture.magFilter = THREE.LinearFilter;
	texture.generateMipmaps = false;
	const rect = new THREE.Vector4(1, 1, 0, 0);
	let fullscreen: HTMLElement | null = null;
	let lastVideo: HTMLVideoElement | null = null;
	let lastDraw = -Infinity;
	let lastTime = -1;
	let lastTheme = '';
	let valid = false;
	let active = false;
	let strength = 0;
	let visibility = 0;
	let checkedSource = '';
	let rejectedSource = '';

	function update(
		now: number,
		renderer: THREE.WebGLRenderer,
		backgroundOpacity: number,
		enabled: boolean
	) {
		strength = 0;
		visibility = 0;
		if (!enabled || backgroundOpacity >= 0.999 || !ctx || !overlayCtx) {
			active = false;
			return;
		}
		if (!fullscreen?.isConnected)
			fullscreen = document.querySelector<HTMLElement>('#intro .intro-fullscreen');
		const video = fullscreen?.querySelector('video');
		const page = fullscreen?.closest('main');
		const reveal = Number(page?.style.getPropertyValue('--intro-fullscreen-reveal') || 0);
		const mask = Number(page?.style.getPropertyValue('--intro-mask-progress') || 0);
		if (
			!fullscreen ||
			!video ||
			!fullscreen.closest('.video-playing') ||
			reveal <= 0.001 ||
			mask >= 0.999 ||
			video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
			!video.videoWidth ||
			!video.videoHeight
		) {
			active = false;
			return;
		}
		const source = video.currentSrc || video.src;
		if (source && source === rejectedSource) {
			active = false;
			return;
		}
		const theme = document.documentElement.dataset.theme || 'light';
		const fresh = !active || video !== lastVideo || theme !== lastTheme || source !== checkedSource;
		active = true;
		if (fresh) valid = false;
		if (fresh || now - lastDraw >= CONTRAST_SAMPLE_INTERVAL) {
			const full = fullscreen.getBoundingClientRect();
			const screen = renderer.domElement.getBoundingClientRect();
			if (full.width > 0 && full.height > 0 && screen.width > 0 && screen.height > 0) {
				rect.set(
					screen.width / full.width,
					screen.height / full.height,
					(screen.left - full.left) / full.width,
					(full.bottom - screen.bottom) / full.height
				);
				const scale = CONTRAST_SAMPLE_SIZE / Math.max(full.width, full.height);
				const w = Math.max(1, Math.round(full.width * scale));
				const h = Math.max(1, Math.round(full.height * scale));
				const resized = sample.width !== w || sample.height !== h;
				if (resized || source !== checkedSource) {
					sample.width = overlay.width = w;
					sample.height = overlay.height = h;
				}
				if (fresh || resized || video.currentTime !== lastTime || !valid) {
					try {
						const fit = Math.max(w / video.videoWidth, h / video.videoHeight);
						const vw = video.videoWidth * fit,
							vh = video.videoHeight * fit;
						ctx.clearRect(0, 0, w, h);
						ctx.drawImage(video, (w - vw) / 2, (h - vh) / 2, vw, vh);

						// Approximate the current CSS radial focus mask at thumbnail resolution.
						// The actual filtered canvas is already generated by video-contours.ts.
						const blur = fullscreen.querySelector<HTMLCanvasElement>('.intro-fullscreen-blur');
						const styles = getComputedStyle(fullscreen);
						const focus = styles.getPropertyValue('--intro-fullscreen-focus');
						const ellipse = focus.match(/ellipse\s+([\d.]+)%\s+([\d.]+)%/);
						const rx = w * (ellipse ? Number(ellipse[1]) / 100 : 0.85);
						const ry = h * (ellipse ? Number(ellipse[2]) / 100 : 0.7);
						const tint = THREE.MathUtils.clamp(
							(parseFloat(styles.getPropertyValue('--intro-fullscreen-tint')) || 0) / 100,
							0,
							1
						);
						const tintColor =
							styles.getPropertyValue('--hero-tunnel-background').trim() ||
							(theme === 'dark' ? '#020a06' : '#f1f5f0');
						function fillFocus(context: CanvasRenderingContext2D, color: string, opacity: number) {
							context.save();
							context.translate(w / 2, h / 2);
							context.scale(rx, ry);
							const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
							const c = new THREE.Color(color);
							const hex = '#' + c.getHexString();
							const stop = (a: number) =>
								hex +
								Math.round(a * opacity * 255)
									.toString(16)
									.padStart(2, '0');
							gradient.addColorStop(0.3, stop(0));
							gradient.addColorStop(0.6, stop(0.35));
							gradient.addColorStop(1, stop(1));
							context.fillStyle = gradient;
							context.fillRect(-w / (2 * rx), -h / (2 * ry), w / rx, h / ry);
							context.restore();
						}
						if (blur && blur.width > 1 && blur.height > 1) {
							overlayCtx.clearRect(0, 0, w, h);
							overlayCtx.drawImage(blur, 0, 0, w, h);
							overlayCtx.globalCompositeOperation = 'destination-in';
							fillFocus(overlayCtx, '#000000', 1);
							overlayCtx.globalCompositeOperation = 'source-over';
							ctx.drawImage(overlay, 0, 0);
						}
						fillFocus(ctx, tintColor, tint);
						// Validate origin cleanliness once per source before uploading to WebGL.
						if (source !== checkedSource) {
							try {
								ctx.getImageData(0, 0, 1, 1);
							} catch {
								rejectedSource = source;
								throw new Error('Video sample is not origin-clean');
							}
							checkedSource = source;
						}
						texture.needsUpdate = true;
						lastVideo = video;
						lastTheme = theme;
						lastTime = video.currentTime;
						valid = true;
					} catch {
						overlayCtx.globalCompositeOperation = 'source-over';
						valid = false;
					}
				}
				lastDraw = now;
			} else valid = false;
		}
		// As the inverse mask covers the video, restore the original theme palette.
		if (valid) {
			visibility = THREE.MathUtils.clamp((1 - backgroundOpacity) * reveal * (1 - mask), 0, 1);
			strength =
				smoothstep(0.02, 0.45, 1 - backgroundOpacity) *
				smoothstep(0.02, 0.3, reveal) *
				(1 - smoothstep(0.55, 1, mask));
		}
	}
	return {
		texture,
		rect,
		update,
		get strength() {
			return strength;
		},
		get visibility() {
			return visibility;
		},
		dispose: () => texture.dispose()
	};
}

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

	const videoContrast = createVideoContrast();
	const screenProjection = new THREE.Matrix4();
	let hasScreenProjection = false;
	const geometry = new THREE.PlaneGeometry(1, 1);
	const material = new THREE.ShaderMaterial({
		uniforms: {
			uOpacity: { value: 1 },
			uTransitionOpacity: { value: 1 },
			uTrailMix: { value: 0 },
			uBurst: { value: 0 },
			uCenterScale: { value: 1 },
			uVideoColor: { value: videoContrast.texture },
			uVideoRect: { value: videoContrast.rect },
			uScreenProjection: { value: screenProjection },
			uTunnelAspect: { value: safeAspect },
			uContrastStrength: { value: 0 },
			uVideoVisibility: { value: 0 },
			uContrastBackground: { value: new THREE.Color('#f1f5f0') },
			uContrastDark: { value: new THREE.Color(DARK_CONTRAST_COLOR) },
			uContrastLight: { value: new THREE.Color(LIGHT_CONTRAST_COLOR) }
		},

		vertexShader: `
			varying vec2 vUv;
			varying vec3 vColor;
			varying vec2 vTunnelPosition;
			varying vec2 vStarCenter;
			varying float vStretch;

			void main() {
				vUv = uv;
				vColor = instanceColor;
				vStarCenter = instanceMatrix[3].xy;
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
			uniform sampler2D uVideoColor;
			uniform vec4 uVideoRect;
			uniform mat4 uScreenProjection;
			uniform float uTunnelAspect;
			uniform float uContrastStrength;
			uniform float uVideoVisibility;
			uniform vec3 uContrastBackground;
			uniform vec3 uContrastDark;
			uniform vec3 uContrastLight;

			varying vec2 vUv;
			varying vec3 vColor;
			varying vec2 vTunnelPosition;
			varying vec2 vStarCenter;
			varying float vStretch;

			void main() {
				float stretch = max(1.0, vStretch);
				float headCenter = mix(0.5, 1.0 - 0.5 / stretch, uTrailMix);
				float pointRadius = length(vec2((vUv.x - headCenter) * stretch, vUv.y - 0.5));
				float core = 1.0 - smoothstep(0.16, 0.34, pointRadius);
				float glow = 1.0 - smoothstep(0.20, 0.50, pointRadius);
				float point = 0.78 * core + 0.22 * glow;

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

				vec3 starColor = vColor;
				if (uContrastStrength > 0.001) {
					// Map the actual tunnel texel through the GLB screen and perspective camera.
					vec2 uv = vStarCenter / vec2(uTunnelAspect, 1.0) * 0.5 + 0.5;
					vec4 clip = uScreenProjection * vec4(1.0 - uv.x, uv.y, 0.0, 1.0);
					if (clip.w > 0.0) {
						vec2 screenUV = clip.xy / clip.w * 0.5 + 0.5;
						vec2 videoUV = screenUV * uVideoRect.xy + uVideoRect.zw;
						if (all(greaterThanEqual(videoUV, vec2(0.0))) && all(lessThanEqual(videoUV, vec2(1.0)))) {
							const vec3 weights = vec3(0.2126, 0.7152, 0.0722);
							// Approximate the remaining tunnel background and inverse-mask cover.
							float bg = dot(mix(uContrastBackground, texture2D(uVideoColor, videoUV).rgb, uVideoVisibility), weights);
							float base = dot(vColor, weights);
							float ratio = (max(bg, base) + 0.05) / (min(bg, base) + 0.05);
							float dark = dot(uContrastDark, weights);
							float light = dot(uContrastLight, weights);
							float darkRatio = (max(bg, dark) + 0.05) / (min(bg, dark) + 0.05);
							float lightRatio = (max(bg, light) + 0.05) / (min(bg, light) + 0.05);
							vec3 candidate = darkRatio > lightRatio ? uContrastDark : uContrastLight;
							float improvement = smoothstep(0.05, 0.8, max(darkRatio, lightRatio) - ratio);
							float amount = (1.0 - smoothstep(2.0, 3.4, ratio)) * improvement * uContrastStrength;
							vec3 adjusted = mix(vColor, candidate, amount);
							float adjustedLuma = dot(adjusted, weights);
							float adjustedRatio = (max(bg, adjustedLuma) + 0.05) / (min(bg, adjustedLuma) + 0.05);
							// Never replace a visible star with a lower-contrast intermediate color.
							if (adjustedRatio >= ratio) starColor = adjusted;
						}
					}
				}
				gl_FragColor = vec4(starColor, min(alpha, 1.0));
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
		material.uniforms.uOpacity.value = Number.isFinite(opacity) ? opacity : 1;
		material.uniforms.uContrastBackground.value.copy(backgroundColor);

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
		const exitSweep = isEntering ? smoothstep(0.18, 1, exitProgress) ** 2 : 0;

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

			const appear = smoothstep(0, STAR_FADE_DURATION, star.age);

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

		const returnOpacity = motion === 'leaving' ? smoothstep(0.08, 0.75, 1 - zoom) : 1;
		material.uniforms.uTransitionOpacity.value = returnOpacity;

		const firstPass = smoothstep(0.08, 0.46, tunnelProgress);
		videoContrast.update(
			now,
			renderer,
			backgroundOpacity,
			hasScreenProjection && zoom >= 1 && motion !== 'normal'
		);
		material.uniforms.uContrastStrength.value = videoContrast.strength;
		material.uniforms.uVideoVisibility.value = videoContrast.visibility;
		const burstProgress = getTunnelBurst(exitProgress);
		const centerGrowth = 0.4 * firstPass + 0.6 * burstProgress;
		material.uniforms.uCenterScale.value = THREE.MathUtils.lerp(1, 4.5, centerGrowth);

		const burst = motion === 'entering' ? burstProgress : 0;
		const trailMix =
			motion === 'entering'
				? 0.45 * smoothstep(0.14, 0.65, tunnelProgress) + 0.55 * Math.sqrt(burst)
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
		videoContrast.dispose();
		geometry.dispose();
		material.dispose();
		target.dispose();
	}

	updateTheme(document.documentElement.dataset.theme === 'dark');

	updateStars(0, 1, 'normal', 0, 0, 0, 0);

	return {
		texture: target.texture,
		setScreenProjection(matrix: THREE.Matrix4 | null) {
			hasScreenProjection = matrix !== null;
			if (matrix) screenProjection.copy(matrix);
		},
		updateTheme,
		render,
		dispose
	};
}
