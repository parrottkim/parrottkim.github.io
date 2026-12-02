import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createManifestoRenderer } from '#lib/features/manifesto/manifesto-texture.ts';

export const models: Record<string, GLTF> = {};
export const videos: Record<string, HTMLVideoElement> = {};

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

async function loadModel(name: string, path: string, loader: GLTFLoader): Promise<void> {
	models[name] = await loader.loadAsync(path);
}

async function loadVideo(name: string, path: string): Promise<void> {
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

export async function loadResources(onProgress: (progress: number) => void): Promise<void> {
	const draco = new DRACOLoader();
	const loader = new GLTFLoader();

	loader.setDRACOLoader(draco);

	const resources = [
		loadFont('400 16px "Pretendard Variable"', '안녕하세요'),
		loadFont('600 16px "Geist"', 'Portfolio'),
		loadFont('400 16px "Geist Mono"', '2026'),
		loadModel('iphone', '/models/iphone.glb', loader),
		loadModel('macbook', '/models/macbook.glb?v=original-002', loader),
		loadVideo('intro-background', '/videos/intro-background.mp4'),
		loadManifesto()
	];

	let completed = 0;

	const results = await Promise.allSettled(
		resources.map((request) =>
			request.finally(() => {
				onProgress(++completed / resources.length);
			})
		)
	);

	for (const result of results) {
		if (result.status === 'rejected') {
			console.error('[Resources] 로딩 실패', result.reason);
		}
	}

	draco.dispose();
}
