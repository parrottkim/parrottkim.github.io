import { syncImages } from "../scenes/images.ts";
import * as T from "three";
import { glslPass } from "#lib/effects/liquid-transition/engine/glass.ts";
import { opticsFor } from "#lib/effects/liquid-transition/engine/optics.ts";
import { surfaceOffset } from "../materials/params.ts";
import { surfaceGL } from "../materials/surface.ts";
import { TargetPool } from "../graph.ts";
import type { Backend } from "./types.ts";
import { landscapeRenderer, resizeDrawingBuffer } from "./three.ts";

export function webgl(canvas: HTMLCanvasElement): Backend {
  const renderer = landscapeRenderer(canvas);
  const targets = new TargetPool(
    (width, height) => new T.WebGLRenderTarget(width, height, { depthBuffer: false }),
    (target) => target.dispose(),
  );
  let landscape: T.FramebufferTexture | undefined;
  const camera = new T.Camera();
  const geometry = new T.PlaneGeometry(2, 2);

  function createMaterial(
    fragmentShader: string,
    vertexShader = `
    varying vec2 v;
    void main(){v=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}`,
  ) {
    return new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
  }
  const surface = createMaterial(surfaceGL);
  const background = createMaterial(glslPass("background"));
  const liquid = createMaterial(glslPass("glass"));
  const offsets = new Float32Array(32);
  // 지원 기기에서는 WebGPU와 같은 반정밀도 표면을 사용한다.
  const opticalSurface = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    type:
      renderer.extensions.has("EXT_color_buffer_float") ||
      renderer.extensions.has("EXT_color_buffer_half_float")
        ? T.HalfFloatType
        : T.UnsignedByteType,
  });
  const glyph = createMaterial(
    `
    uniform sampler2D atlas; varying vec2 coord; varying vec4 tint;
    void main(){
      vec4 sampleColor=texture2D(atlas,coord);
      gl_FragColor=tint.a==0. ? sampleColor : vec4(tint.rgb,sampleColor.a);
    }`,
    `
    uniform float scrollOffset;
    attribute vec4 rgba;
    varying vec2 coord; varying vec4 tint;
    void main(){coord=uv;tint=rgba;gl_Position=vec4(position.x,position.y+scrollOffset,0.,1.);}`,
  );
  glyph.uniforms = { scrollOffset: { value: 0 }, atlas: { value: null } };
  glyph.side = T.DoubleSide;
  glyph.transparent = true;
  const quad = new T.Mesh(geometry, surface);
  quad.frustumCulled = false;
  const batch = new T.BufferGeometry();
  const text = new T.Mesh(batch, glyph);
  text.frustumCulled = false;
  const photos = new Map<HTMLCanvasElement, T.Texture>();
  const texture = new T.Texture();
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  let atlasRevision = -1;
  let buffer: T.InterleavedBuffer;
  let lastVertices: Float32Array | undefined;

  function draw(
    material: T.ShaderMaterial,
    uniforms: Record<string, unknown>,
    target: T.WebGLRenderTarget | null,
  ) {
    for (const [key, value] of Object.entries(uniforms)) {
      (material.uniforms[key] ??= { value }).value = value;
    }
    quad.material = material;
    renderer.setRenderTarget(target);
    try {
      renderer.render(quad, camera);
    } finally {
      renderer.setRenderTarget(null);
    }
  }
  return {
    canvas,
    landscape: () => renderer,
    resize(width, height) {
      resizeDrawingBuffer(renderer, width, height);
      targets.resize(width, height);
      opticalSurface.setSize(width, height);
      landscape?.dispose();
      landscape = undefined;
    },
    scene(output, params, { atlas, vertices, images = [] }) {
      if (lastVertices !== vertices) {
        syncImages(
          photos,
          images,
          (source) => {
            const photo = new T.CanvasTexture(source);
            photo.flipY = false;
            photo.generateMipmaps = false;
            photo.minFilter = T.LinearFilter;
            return photo;
          },
          (photo) => photo.dispose(),
        );
      }
      let source = null;
      if (params[surfaceOffset.landscape]) {
        if (!landscape) {
          landscape = new T.FramebufferTexture(canvas.width, canvas.height);
          landscape.minFilter = landscape.magFilter = T.LinearFilter;
        }
        renderer.copyFramebufferToTexture(landscape);
        source = landscape;
      }
      draw(surface, { p: params, source }, targets.get(output));
      if (!vertices.length) {
        lastVertices = vertices;
        return;
      }
      if (atlasRevision !== atlas.revision) {
        texture.image = atlas.image;
        texture.needsUpdate = true;
        atlasRevision = atlas.revision;
      }
      if (lastVertices !== vertices) {
        if (!buffer || buffer.array.length < vertices.length) {
          batch.dispose();
          buffer = new T.InterleavedBuffer(new Float32Array(Math.max(16384, vertices.length)), 8);
          batch.setAttribute("position", new T.InterleavedBufferAttribute(buffer, 2, 0));
          batch.setAttribute("uv", new T.InterleavedBufferAttribute(buffer, 2, 2));
          batch.setAttribute("rgba", new T.InterleavedBufferAttribute(buffer, 4, 4));
        }
        buffer.array.set(vertices);
        buffer.needsUpdate = true;
        lastVertices = vertices;
      }
      glyph.uniforms.scrollOffset.value = params[surfaceOffset.scroll];
      renderer.setRenderTarget(targets.get(output));
      renderer.autoClear = false;
      try {
        const drawBatch = (source: T.Texture, start: number, count: number) => {
          glyph.uniforms.atlas.value = source;
          glyph.uniformsNeedUpdate = true;
          batch.setDrawRange(start, count);
          renderer.render(text, camera);
        };
        images.forEach((image, i) => drawBatch(photos.get(image)!, i * 6, 6));
        const firstGlyph = images.length * 6;
        if (firstGlyph < vertices.length / 8) {
          drawBatch(texture, firstGlyph, vertices.length / 8 - firstGlyph);
        }
      } finally {
        renderer.autoClear = true;
        renderer.setRenderTarget(null);
      }
    },
    transition(previous, next, output, motion, dpr) {
      const { width, height } = canvas;
      const optics = opticsFor(motion);
      offsets.fill(0);
      offsets.set(motion.offsets);
      const uniforms = {
        ...optics,
        size: [width, height],
        dpr,
        merge: motion.merge,
        count: motion.count,
        breakup: 1,
        circles: motion.circles,
        offsets,
        motion: motion.motion,
        angle: (optics.angle * Math.PI) / 180,
        convergence: optics.glareConvergence,
        opposite: optics.glareOpposite,
      };
      const plain = targets.get(previous).texture;
      draw(
        background,
        { u: uniforms, page: plain, ink: targets.get(next).texture },
        opticalSurface,
      );
      draw(liquid, { u: uniforms, page: opticalSurface.texture, plain }, targets.get(output));
    },
    composite(source, params) {
      draw(surface, { p: params, source: targets.get(source).texture }, null);
    },
    dispose() {
      for (const photo of photos.values()) {
        photo.dispose();
      }
      photos.clear();
      landscape?.dispose();
      landscape = undefined;
      for (const resource of [
        targets,
        geometry,
        surface,
        opticalSurface,
        background,
        liquid,
        glyph,
        batch,
        texture,
      ]) {
        resource.dispose();
      }
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
}
