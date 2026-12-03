import {
	DataUtils,
	EquirectangularReflectionMapping,
	FloatType,
	HalfFloatType,
	MathUtils
} from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export async function loadStudioEnvironment(signal: AbortSignal) {
	const response = await fetch('/hdri/studio_small_03_1k.hdr', { signal });
	if (!response.ok) throw new Error(`Studio HDRI request failed (${response.status})`);

	const buffer = await response.arrayBuffer();
	if (signal.aborted) throw signal.reason;

	const texture = new HDRLoader().setDataType(FloatType).createDataTexture(buffer);
	const source = texture.image.data as Float32Array;
	const pixels = new Uint16Array(source.length);
	const neutralize = 0.8;
	const opaque = DataUtils.toHalfFloat(1);

	for (let i = 0; i < source.length; i += 4) {
		const r = source[i];
		const g = source[i + 1];
		const b = source[i + 2];
		const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;

		pixels[i] = DataUtils.toHalfFloat(MathUtils.lerp(r, luminance, neutralize));
		pixels[i + 1] = DataUtils.toHalfFloat(MathUtils.lerp(g, luminance, neutralize));
		pixels[i + 2] = DataUtils.toHalfFloat(MathUtils.lerp(b, luminance, neutralize));
		pixels[i + 3] = opaque;
	}

	// WebGL2 can linearly filter RGBA16F without OES_texture_float_linear.
	texture.image.data = pixels;
	texture.type = HalfFloatType;
	texture.mapping = EquirectangularReflectionMapping;
	texture.needsUpdate = true;
	return texture;
}
