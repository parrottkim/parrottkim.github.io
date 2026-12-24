import { glass } from '../config.js';
import type { StudioSettings } from './types.js';
import { MultiPassRenderer } from './GLUtils.js';
import { buildSmoothCorners } from './smoothShapeUtils.js';
import { buildRectangleContour } from './contourUtils.js';
import { shaders } from './shader-sources.js';
export const defaults = {
    width: 200,
    height: 200,
    radius: 50,
    smoothing: 100,
    merge: .05,
    showCircle: true,
    thickness: glass.thickness.px,
    distance: glass.refraction.distance,
    ior: Math.max(1, glass.refraction.index),
    dispersion: glass.dispersion,
    blur: 0,
    blurEdge: true,
    fresnel: glass.reflection.fresnel,
    fresnelRange: 30,
    fresnelHardness: glass.roughness,
    glare: glass.reflection.glare,
    glareRange: 30,
    glareHardness: glass.roughness,
    glareConvergence: 0.625 * (1 - glass.roughness),
    glareOpposite: .8,
    angle: 0,
    darkWidth: 1,
    darkFactor: .6,
    darkSoftness: 0,
    darkFade: .67,
    darkRange: .75,
    darkLighting: .25,
    shadow: .15,
    shadowExpand: 25,
    step: 9,
    bg: 0,
};
export class Studio {
    canvas;
    uploads = 0;
    passes = 0;
    frames = 0;
    error = 0;
    source?: HTMLCanvasElement;
    ink?: WebGLTexture | null;
    revision = -1;
    blurKey = -1;
    weights: number[] = [];
    renderer;
    gl;
    texture;
    size = '';
    geometryKey = '';
    geometry!: ReturnType<typeof buildSmoothCorners>;
    contour!: ReturnType<typeof buildRectangleContour>;
    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        const gl = canvas.getContext('webgl2');
        if (!gl)
            throw Error('WebGL2 unavailable');
        this.gl = gl;
        const vertex = shaders.vertex;
        this.renderer = new MultiPassRenderer(canvas, [
            { name: 'bgPass', shader: { vertex, fragment: shaders['fragment-bg'] } },
            { name: 'vBlurPass', shader: { vertex, fragment: shaders['fragment-bg-vblur'] }, inputs: { u_prevPassTexture: 'bgPass' } },
            { name: 'hBlurPass', shader: { vertex, fragment: shaders['fragment-bg-hblur'] }, inputs: { u_prevPassTexture: 'vBlurPass' } },
            { name: 'mainPass', shader: { vertex, fragment: shaders['fragment-main'] }, inputs: { u_blurredBg: 'hBlurPass', u_bg: 'bgPass' }, outputToScreen: true }
        ]);
        this.texture = this.createTexture();
    }
    createTexture() {
        const gl = this.gl;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
        return texture;
    }
    setInk(canvas: HTMLCanvasElement) {
        const gl = this.gl;
        this.ink ??= this.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.ink);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }
    render(w: number, h: number, dpr: number, x: number, y: number, s: StudioSettings = defaults, source?: HTMLCanvasElement, revision = 0) {
        const gl = this.gl;
        const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
        const key = `${W},${H}`;
        if (key !== this.size) {
            this.canvas.width = W;
            this.canvas.height = H;
            this.renderer.resize(W, H);
            this.size = key;
        }
        gl.viewport(0, 0, W, H);
        const radius = Math.min(s.width, s.height) * s.radius / 200;
        const g = { width: s.width, height: s.height, radius, smoothing: s.smoothing / 100 };
        const gkey = JSON.stringify(g);
        if (gkey !== this.geometryKey) {
            this.geometry = buildSmoothCorners(g);
            this.contour = buildRectangleContour(g);
            this.geometryKey = gkey;
        }
        const r = Math.max(0, Math.min(200, Math.round(s.blur)));
        if (r !== this.blurKey) {
            const weights = Array.from({ length: 201 }, (_, i) => i === 0 ? 1 : i <= r ? Math.exp(-.5 * (i / (r / 3)) ** 2) : 0);
            const sum = 2 * weights.reduce((a, b) => a + b, 0) - 1;
            this.weights = weights.map(v => v / sum);
            this.blurKey = r;
        }
        if (source && (source !== this.source || revision !== this.revision)) {
            gl.bindTexture(gl.TEXTURE_2D, this.texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            this.source = source;
            this.revision = revision;
            this.uploads++;
        }
        this.renderer.setUniforms({ u_motion: s.motion ?? [0,0,w/h,0], u_breakup: +!!s.breakup, u_castShadow: s.shadow });
        const ink = s.breakup ? { u_ink: this.ink, u_offsets: s.offsets } : {};
        this.renderer.setUniforms({ u_circles: s.circles, u_count: s.count, u_resolution: [W, H], u_dpr: dpr, u_blurWeights: this.weights, u_blurRadius: r, u_mouse: [x * dpr, H - y * dpr], u_mouseSpring: [x * dpr, H - y * dpr], u_shapeWidth: s.width, u_shapeHeight: s.height, u_shapeRadius: radius, u_cornerHorizontal: this.geometry.horizontal, u_cornerVertical: this.geometry.vertical, u_mergeRate: s.merge, u_glareAngle: s.angle * Math.PI / 180, u_showShape1: +s.showCircle });
        this.renderer.render({ bgPass: { ...ink, u_bgType: source ? 3 : s.bg, u_bgTexture: this.texture, u_bgTextureRatio: source ? source.width / source.height : 1, u_bgTextureReady: +!!source, u_shadowExpand: Math.max(.01, s.shadowExpand), u_shadowFactor: s.shadow, u_shadowPosition: [0, 10] }, mainPass: { u_tint: [1, 1, 1, 0], u_refThickness: Math.max(.01, s.thickness), u_refDistance: s.distance, u_refFactor: Math.max(1, s.ior), u_refDispersion: s.dispersion, u_refFresnelRange: Math.max(.01, s.fresnelRange), u_refFresnelHardness: s.fresnelHardness, u_refFresnelFactor: s.fresnel, u_darkEdgeWidth: s.darkWidth, u_darkEdgeFactor: s.darkFactor, u_darkEdgeSoftness: s.darkSoftness, u_darkEdgeFade: s.darkFade, u_darkEdgeRange: s.darkRange, u_darkEdgeLighting: s.darkLighting, u_contourCount: this.contour.count, u_contourPoints: Array.from(this.contour.points), u_glareRange: Math.max(.01, s.glareRange), u_glareHardness: s.glareHardness, u_glareConvergence: s.glareConvergence, u_glareOppositeFactor: s.glareOpposite, u_glareFactor: s.glare, u_blurEdge: +s.blurEdge, STEP: s.step } }, r === 0);
        this.passes = r === 0 ? 2 : 4;
        this.frames++;
        if (this.frames === 1) {
            this.checkError();
        }
    }
    checkError() { this.error = this.gl.getError(); return this.error; }
    pixels() { const gl = this.gl; const a = new Uint8Array(this.canvas.width * this.canvas.height * 4); gl.readPixels(0, 0, this.canvas.width, this.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; }
    dispose() { this.renderer.dispose(); this.gl.deleteTexture(this.texture); if (this.ink) this.gl.deleteTexture(this.ink); }
}
