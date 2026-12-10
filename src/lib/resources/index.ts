import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import type { DataTexture } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { loadStudioEnvironment } from '#lib/features/hero/studio-environment.ts';
import { createManifestoRenderer } from '#lib/features/manifesto/manifesto-texture.ts';

type ModelName = 'iphone' | 'macbook';
type VideoName = 'intro-background';

export const models: Partial<Record<ModelName, GLTF>> = {};
export const videos: Partial<Record<VideoName, HTMLVideoElement>> = {};

let manifestoRenderer: ReturnType<typeof createManifestoRenderer> | undefined;

async function loadManifesto(): Promise<void> {
	if (window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
		manifestoRenderer ??= createManifestoRenderer();
	}
}

export function takeManifestoRenderer() {
	// The mounted section owns the renderer from this point on.
	const prepared = manifestoRenderer;
	manifestoRenderer = undefined;
	return prepared === undefined ? createManifestoRenderer() : prepared;
}

async function loadFont(font: string, text: string): Promise<void> {
	const faces = await document.fonts.load(font, text);

	if (!faces.length || faces.some((face) => face.status !== 'loaded')) {
		throw new Error(`Font loading failed: ${font}`);
	}
}

async function loadModel(
	name: ModelName,
	path: string,
	loader: GLTFLoader,
	report: (fraction: number) => void
): Promise<void> {
	models[name] = await loader.loadAsync(path, ({ loaded, total }) => {
		// Reserve the final step for parsing the model and its textures.
		if (total > 0) report(0.9 * Math.min(loaded / total, 1));
	});
}

async function loadVideo(name: VideoName, path: string): Promise<void> {
	const video = document.createElement('video');

	video.preload = 'auto';
	video.muted = true;
	video.playsInline = true;
	videos[name] = video;

	await new Promise<void>((resolve, reject) => {
		const cleanup = () => {
			clearTimeout(timeout);
			video.removeEventListener('loadeddata', onLoaded);
			video.removeEventListener('error', onError);
		};

		const onLoaded = () => {
			cleanup();
			resolve();
		};

		const onError = () => {
			cleanup();
			reject(new Error(`Video loading failed: ${path}`));
		};

		const timeout = window.setTimeout(onError, 15000);

		video.addEventListener('loadeddata', onLoaded);
		video.addEventListener('error', onError);

		video.src = path;
		video.load();

		if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
			onLoaded();
		}
	});
}

export function loadResources(onProgress: (progress: number) => void, studioSignal: AbortSignal) {
	const draco = new DRACOLoader();
	const loader = new GLTFLoader();
	let studioEnvironment: DataTexture | null | undefined;

	loader.setDRACOLoader(draco);

	async function loadStudio() {
		try {
			studioEnvironment = await loadStudioEnvironment(studioSignal);
		} catch (error) {
			studioEnvironment = null;
			console.warn('[Hero] HDRI 로딩 실패', error);
		}
	}

	const resources: ((report: (fraction: number) => void) => Promise<void>)[] = [
		loadStudio,
		() => loadFont('400 16px "Pretendard Variable"', '안녕하세요'),
		() => loadFont('600 16px "Geist"', 'Portfolio'),
		() => loadFont('400 16px "Geist Mono"', '2026'),
		(report) => loadModel('iphone', '/models/iphone.glb', loader, report),
		(report) => loadModel('macbook', '/models/macbook.glb?v=original-002', loader, report),
		() => loadVideo('intro-background', '/videos/intro-background.mp4'),
		loadManifesto
	];

	const fractions = resources.map(() => 0);

	const done = Promise.allSettled(
		resources.map(async (load, index) => {
			function report(fraction: number) {
				if (fraction <= fractions[index]) return;
				fractions[index] = fraction;
				onProgress(fractions.reduce((sum, value) => sum + value, 0) / resources.length);
			}

			try {
				await load(report);
			} finally {
				report(1);
			}
		})
	).then((results) => {
		for (const result of results) {
			if (result.status === 'rejected') {
				console.error('[Resources] 로딩 실패', result.reason);
			}
		}
		draco.dispose();
	});

	return {
		done,
		get studioEnvironment() {
			return studioEnvironment;
		}
	};
}
