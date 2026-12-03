import {
	Camera,
	Color,
	GLSL3,
	Mesh,
	NearestFilter,
	NoBlending,
	PlaneGeometry,
	Scene,
	ShaderMaterial,
	SRGBColorSpace,
	Vector2,
	Vector4,
	VideoTexture,
	WebGLRenderer,
	WebGLRenderTarget
} from 'three';

// The video rectangle in the contour canvas, normalized to the canvas size.
export type ContourCrop = { x: number; y: number; w: number; h: number };

const vertexShader = /* glsl */ `
	void main() {
		gl_Position = vec4(position.xy, 0.0, 1.0);
	}
`;

const gradientShader = /* glsl */ `
	uniform sampler2D uVideo;
	uniform vec2 uSize;
	uniform vec4 uCrop;
	out vec4 outputColor;

	float luminance(vec2 p) {
		vec2 uv = (p / uSize - uCrop.xy) / uCrop.zw;
		if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
		return dot(texture(uVideo, vec2(uv.x, 1.0 - uv.y)).rgb, vec3(0.2126, 0.7152, 0.0722));
	}

	void main() {
		vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
		if (any(lessThan(p, vec2(1.0))) || any(greaterThan(p, uSize - 1.0))) {
			outputColor = vec4(0.0);
			return;
		}

		float descending = luminance(p + vec2(1.0, 1.0)) - luminance(p + vec2(-1.0, -1.0));
		float ascending = luminance(p + vec2(1.0, -1.0)) - luminance(p + vec2(-1.0, 1.0));
		float dx = descending + ascending + 2.0 * (luminance(p + vec2(1.0, 0.0)) - luminance(p - vec2(1.0, 0.0)));
		float dy = descending - ascending + 2.0 * (luminance(p + vec2(0.0, 1.0)) - luminance(p - vec2(0.0, 1.0)));
		float horizontal = abs(dx);
		float vertical = abs(dy);

		int direction = dx * dy > 0.0 ? 2 : 3;
		if (vertical <= horizontal * 0.414) direction = 0;
		else if (horizontal <= vertical * 0.414) direction = 1;

		// Preserve enough precision for line thinning in an RGBA8 render target.
		int magnitude = int(round(length(vec2(dx, dy)) * (255.0 * 32.0)));
		outputColor = vec4(float(magnitude >> 8), float(magnitude & 255), float(direction) * 85.0, 255.0) / 255.0;
	}
`;

const thinningShader = /* glsl */ `
	uniform sampler2D uGradient;
	uniform vec3 uTint;
	out vec4 outputColor;

	int magnitude(vec4 gradient) {
		ivec2 bytes = ivec2(round(gradient.rg * 255.0));
		return (bytes.x << 8) + bytes.y;
	}

	void main() {
		ivec2 p = ivec2(gl_FragCoord.xy);
		vec4 gradient = texelFetch(uGradient, p, 0);
		int strength = magnitude(gradient);
		if (strength <= 30 * 4 * 32) {
			outputColor = vec4(0.0);
			return;
		}

		int direction = int(round(gradient.b * 3.0));
		// The texture's Y axis runs opposite to the video crop's Y axis.
		ivec2 stepDir = direction == 0 ? ivec2(1, 0) : direction == 1 ? ivec2(0, -1)
			: direction == 2 ? ivec2(1, -1) : ivec2(-1, -1);
		int before = magnitude(texelFetch(uGradient, p - stepDir, 0));
		int after = magnitude(texelFetch(uGradient, p + stepDir, 0));
		float contrast = float(strength) / (4.0 * 32.0);
		float alpha = strength >= before && strength > after ? min(1.0, (contrast - 30.0) / 46.0) : 0.0;
		outputColor = vec4(uTint * alpha, alpha);
	}
`;

export function createGpuContours(video: HTMLVideoElement) {
	const canvas = document.createElement('canvas');
	const context = canvas.getContext('webgl2', {
		alpha: true,
		antialias: false,
		depth: false,
		premultipliedAlpha: true
	});
	if (!context) return;

	const renderer = new WebGLRenderer({
		canvas,
		context,
		alpha: true,
		antialias: false,
		depth: false
	});
	const videoTexture = new VideoTexture(video);
	const target = new WebGLRenderTarget(1, 1, {
		minFilter: NearestFilter,
		magFilter: NearestFilter,
		depthBuffer: false
	});
	const gradientUniforms = {
		uVideo: { value: videoTexture },
		uSize: { value: new Vector2() },
		uCrop: { value: new Vector4() }
	};
	const thinningUniforms = {
		uGradient: { value: target.texture },
		uTint: { value: new Color() }
	};
	const materialOptions = {
		glslVersion: GLSL3,
		vertexShader,
		blending: NoBlending,
		depthTest: false,
		depthWrite: false,
		toneMapped: false
	};
	const gradient = new ShaderMaterial({
		...materialOptions,
		uniforms: gradientUniforms,
		fragmentShader: gradientShader
	});
	const thinning = new ShaderMaterial({
		...materialOptions,
		uniforms: thinningUniforms,
		fragmentShader: thinningShader
	});
	const scene = new Scene();
	const camera = new Camera();
	const geometry = new PlaneGeometry(2, 2);
	const pass = new Mesh(geometry, gradient);
	pass.frustumCulled = false;
	scene.add(pass);
	renderer.autoClear = false;
	renderer.setRenderTarget(target);
	renderer.compile(scene, camera);
	renderer.setRenderTarget(null);
	pass.material = thinning;
	renderer.compile(scene, camera);

	const tint = new Color();
	return {
		canvas,
		setTint(color: string) {
			tint.setStyle(color).getRGB(thinningUniforms.uTint.value, SRGBColorSpace);
		},
		resize(width: number, height: number) {
			gradientUniforms.uSize.value.set(width, height);
			target.setSize(width, height);
			renderer.setSize(width, height, false);
		},
		draw({ x, y, w, h }: ContourCrop) {
			if (context.isContextLost()) return false;
			// Dithering would corrupt the packed gradient between passes.
			context.disable(context.DITHER);
			gradientUniforms.uCrop.value.set(x, y, w, h);
			pass.material = gradient;
			renderer.setRenderTarget(target);
			renderer.render(scene, camera);
			pass.material = thinning;
			renderer.setRenderTarget(null);
			renderer.render(scene, camera);
			return true;
		},
		destroy() {
			videoTexture.dispose();
			target.dispose();
			geometry.dispose();
			gradient.dispose();
			thinning.dispose();
			renderer.dispose();
			canvas.remove();
		}
	};
}
