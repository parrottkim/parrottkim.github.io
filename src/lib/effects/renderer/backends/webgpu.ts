/// <reference types="@webgpu/types" />
import { createGlassPipeline } from "#lib/effects/liquid-transition/engine/webgpu.ts";

import {
  surfaceByteLength,
  surfaceOffset,
  surfaceRows,
  surfaceRowCount,
} from "../materials/params.ts";
import { surfaceGPU } from "../materials/surface.ts";
import { landscapeRenderer, resizeDrawingBuffer } from "./three.ts";
import { syncImages } from "../scenes/images.ts";
import { TargetPool } from "../graph.ts";
import type { Backend, Params } from "./types.ts";

const glyphShader = /* wgsl */ `
struct Vertex {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) color:vec4f,
}
@group(0) @binding(2) var<uniform> params:array<vec4f,${surfaceRowCount}>;
@vertex fn vs(@location(0) rect:vec4f,@location(1) color:vec4f)->Vertex {
  return Vertex(vec4f(rect.x,rect.y+params[${surfaceRows.muted}].w,0.,1.),rect.zw,color);
}
@group(0) @binding(0) var atlas:texture_2d<f32>;
@group(0) @binding(1) var linear:sampler;
@fragment fn fs(v:Vertex)->@location(0) vec4f{
  let pixel = textureSample(atlas,linear,v.uv);
  return select(vec4f(v.color.rgb,pixel.a),pixel,v.color.a==0.);
}`;

export async function webgpu(
  canvas: HTMLCanvasElement,
  lost: (error: unknown) => void,
  signal: AbortSignal,
): Promise<Backend> {
  const adapter = await navigator.gpu.requestAdapter();
  signal.throwIfAborted();
  if (!adapter) {
    throw Error("WebGPU adapter unavailable");
  }
  const device = await adapter.requestDevice();
  let disposed = false;
  let ready = false;
  const listeners = new AbortController();
  let configured: GPUCanvasContext | undefined;
  try {
    signal.throwIfAborted();
    const context = canvas.getContext("webgpu");
    if (!context) throw Error("WebGPU canvas context unavailable");
    const format = navigator.gpu.getPreferredCanvasFormat();
    const deviceLoss = device.lost.then((info) => {
      const error = new Error(info.message || "WebGPU device lost");
      if (ready && !disposed) lost(error);
      throw error;
    });
    const canceled = new Promise<never>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
        signal: listeners.signal,
      });
    });
    const stopped = Promise.race([deviceLoss, canceled]);
    const transition = await Promise.race([
      stopped,
      createGlassPipeline(device, "rgba8unorm", signal),
    ]);
    const surface = device.createShaderModule({ code: surfaceGPU });
    const pipeline = (format: GPUTextureFormat) =>
      device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: surface, entryPoint: "vs" },
        fragment: { module: surface, entryPoint: "fs", targets: [{ format }] },
      });
    const glyph = device.createShaderModule({ code: glyphShader });
    const [scene, composite, text] = await Promise.race([
      stopped,
      Promise.all([
        pipeline("rgba8unorm"),
        pipeline(format),
        device.createRenderPipelineAsync({
          layout: "auto",
          vertex: {
            module: glyph,
            entryPoint: "vs",
            buffers: [
              {
                arrayStride: 32,
                attributes: [
                  { shaderLocation: 0, offset: 0, format: "float32x4" },
                  { shaderLocation: 1, offset: 16, format: "float32x4" },
                ],
              },
            ],
          },
          fragment: {
            module: glyph,
            entryPoint: "fs",
            targets: [
              {
                format: "rgba8unorm",
                blend: {
                  color: {
                    srcFactor: "src-alpha",
                    dstFactor: "one-minus-src-alpha",
                  },
                  alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
                },
              },
            ],
          },
        }),
      ]),
    ]);
    const sampler = device.createSampler({
      minFilter: "linear",
      magFilter: "linear",
    });
    const params = device.createBuffer({
      size: surfaceByteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const texture = (width: number, height: number) =>
      device.createTexture({
        size: [width, height],
        format: "rgba8unorm",
        usage:
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.RENDER_ATTACHMENT |
          GPUTextureUsage.COPY_DST,
      });
    const targets = new TargetPool(texture, (target) => target.destroy());
    const dummy = texture(1, 1);
    let terrain: GPUTexture | undefined;
    let landscapeGL: ReturnType<typeof landscapeRenderer> | undefined;
    const photos = new Map<HTMLCanvasElement, GPUTexture>();
    let font: GPUTexture | undefined;
    let atlasRevision = -1;
    let buffer: GPUBuffer | undefined;
    let lastVertices: Params | undefined;
    let targetPair = "";
    const groups = new Map<GPUTexture, GPUBindGroup>();

    function getBindGroup(renderPipeline: GPURenderPipeline, image: GPUTexture) {
      const cached = groups.get(image);
      if (cached) return cached;

      const entries: GPUBindGroupEntry[] =
        renderPipeline === text
          ? [
              { binding: 0, resource: image.createView() },
              { binding: 1, resource: sampler },
              { binding: 2, resource: { buffer: params } },
            ]
          : [
              { binding: 0, resource: { buffer: params } },
              { binding: 1, resource: image.createView() },
              { binding: 2, resource: sampler },
            ];

      const result = device.createBindGroup({
        layout: renderPipeline.getBindGroupLayout(0),
        entries,
      });
      groups.set(image, result);
      return result;
    }

    function draw(
      renderPipeline: GPURenderPipeline,
      surfaceParams: Params,
      input: GPUTexture,
      output: GPUTexture,
      count = 0,
      images: HTMLCanvasElement[] = [],
    ) {
      surfaceParams[surfaceOffset.bufferWidth] = canvas.width;
      surfaceParams[surfaceOffset.bufferHeight] = canvas.height;
      device.queue.writeBuffer(params, 0, surfaceParams);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: output.createView(),
            loadOp: "clear",
            storeOp: "store",
          },
        ],
      });
      pass.setPipeline(renderPipeline);
      pass.setBindGroup(0, getBindGroup(renderPipeline, input));
      pass.draw(3);
      if (count && buffer && font) {
        pass.setPipeline(text);
        pass.setVertexBuffer(0, buffer);
        images.forEach((image, i) => {
          pass.setBindGroup(0, getBindGroup(text, photos.get(image)!));
          pass.draw(6, 1, i * 6);
        });
        const firstGlyph = images.length * 6;
        if (firstGlyph < count) {
          pass.setBindGroup(0, getBindGroup(text, font));
          pass.draw(count - firstGlyph, 1, firstGlyph);
        }
      }
      pass.end();
      device.queue.submit([encoder.finish()]);
    }
    device.addEventListener(
      "uncapturederror",
      (event) => {
        if (!disposed) lost(event.error.message);
      },
      { signal: listeners.signal },
    );
    device.pushErrorScope("validation");
    try {
      context.configure({ device, format, alphaMode: "opaque" });
      configured = context;
    } catch (error) {
      void device.popErrorScope().catch(() => {});
      throw error;
    }
    const configurationError = await Promise.race([stopped, device.popErrorScope()]);
    if (configurationError) throw configurationError;
    signal.throwIfAborted();
    ready = true;
    return {
      canvas,
      landscape() {
        if (landscapeGL) return landscapeGL;

        // 홈에 처음 진입할 때만 Three.js용 캔버스를 만든다.
        const input = document.createElement("canvas");
        input.addEventListener(
          "webglcontextlost",
          (event) => {
            event.preventDefault();
            if (!disposed) {
              lost(event);
            }
          },
          { signal: listeners.signal },
        );
        landscapeGL = landscapeRenderer(input);
        resizeDrawingBuffer(landscapeGL, canvas.width, canvas.height);
        return landscapeGL;
      },
      resize(width, height) {
        if (Math.max(width, height) > device.limits.maxTextureDimension2D) {
          throw new RangeError("Viewport exceeds the WebGPU texture size limit");
        }
        canvas.width = width;
        canvas.height = height;
        if (landscapeGL) {
          resizeDrawingBuffer(landscapeGL, width, height);
        }
        groups.clear();
        targetPair = "";
        terrain?.destroy();
        terrain = undefined;
        targets.resize(width, height);
      },
      scene(output, surfaceParams, { atlas, vertices, images = [] }) {
        if (lastVertices !== vertices) {
          syncImages(
            photos,
            images,
            (source) => {
              const { width, height } = source;
              const photo = texture(width, height);
              try {
                device.queue.copyExternalImageToTexture({ source }, { texture: photo }, [
                  width,
                  height,
                ]);
              } catch (error) {
                photo.destroy();
                throw error;
              }
              return photo;
            },
            (photo) => {
              groups.delete(photo);
              photo.destroy();
            },
          );
        }
        if (surfaceParams[surfaceOffset.landscape] && landscapeGL) {
          terrain ??= texture(canvas.width, canvas.height);
          device.queue.copyExternalImageToTexture(
            { source: landscapeGL.domElement },
            { texture: terrain },
            [canvas.width, canvas.height],
          );
        }
        if (vertices.length && atlas.revision !== atlasRevision) {
          const { width, height } = atlas.image;
          font ??= texture(width, height);
          device.queue.copyExternalImageToTexture({ source: atlas.image }, { texture: font }, [
            width,
            height,
          ]);
          atlasRevision = atlas.revision;
        }
        if (lastVertices !== vertices && vertices.length) {
          if (!buffer || buffer.size < vertices.byteLength) {
            buffer?.destroy();
            buffer = device.createBuffer({
              size: Math.max(65536, vertices.byteLength),
              usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
            });
          }
          device.queue.writeBuffer(buffer, 0, vertices);
        }
        lastVertices = vertices;
        draw(
          scene,
          surfaceParams,
          terrain ?? dummy,
          targets.get(output),
          vertices.length / 8,
          images,
        );
      },
      transition(previous, next, output, motion, dpr) {
        const { width, height } = canvas;
        const pair = `${previous},${next}`;
        if (targetPair !== pair) {
          transition.resize(width, height, targets.get(previous), targets.get(next));
          targetPair = pair;
        }
        transition.render(motion, dpr, targets.get(output));
      },
      composite(source, surfaceParams) {
        draw(composite, surfaceParams, targets.get(source), context.getCurrentTexture());
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        listeners.abort();
        landscapeGL?.dispose();
        landscapeGL?.forceContextLoss();
        landscapeGL = undefined;
        photos.clear();
        groups.clear();
        targets.dispose();
        transition.dispose();
        context.unconfigure();
        device.destroy();
      },
    };
  } catch (error) {
    disposed = true;
    listeners.abort();
    try {
      configured?.unconfigure();
    } finally {
      device.destroy();
    }
    throw error;
  }
}
