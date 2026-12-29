/// <reference types="@webgpu/types" />
import type { Scene } from "../motion/transition-scene.ts";
import { opticsFor } from "./optics.ts";
import { wgslPasses } from "./glass.ts";

function shaderSource() {
  return /* wgsl */ `
struct Params {
  size: vec2f, dpr: f32, merge: f32,
  count: u32, breakup: u32, shadow: f32, shadowExpand: f32,
  circles: array<vec4f,16>,
  offsets: array<vec4f,16>,
  thickness: f32, distance: f32, ior: f32, dispersion: f32,
  fresnel: f32, fresnelRange: f32, fresnelHardness: f32, angle: f32,
  glare: f32, glareRange: f32, glareHardness: f32, convergence: f32,
  opposite: f32, darkWidth: f32, darkFactor: f32, darkSoftness: f32,
  darkFade: f32, darkRange: f32,
  motion: vec4f,
}
@group(0) @binding(0) var<uniform> u: Params;
@group(0) @binding(1) var page: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;
@group(0) @binding(3) var ink: texture_2d<f32>;

const PI = 3.141592653589793;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let vertices = array<vec2f,3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return vec4f(vertices[i], 0, 1);
}
fn flip(uv: vec2f) -> vec2f { return vec2f(uv.x, 1.0-uv.y); }
fn readPage(uv: vec2f) -> vec3f {
  return textureSampleLevel(page, linearSampler, flip(uv), 0.0).rgb;
}
${wgslPasses()}
`;
}

// 모션 벡터를 16바이트 경계에 맞추기 위해 실수 두 칸을 비운다.
const uniformSize = 640;

export async function createGlassPipeline(
  device: GPUDevice,
  format: GPUTextureFormat,
  signal: AbortSignal,
) {
  const code = shaderSource();
  const module = device.createShaderModule({ code });
  const info = await module.getCompilationInfo();
  signal.throwIfAborted();
  const errors = info.messages.filter((m) => m.type === "error");
  if (errors.length) {
    throw Error(errors.map((m) => m.message).join("\n"));
  }
  const pipeline = (entryPoint: string, format: GPUTextureFormat) =>
    device.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint, targets: [{ format }] },
    });
  const [bg, glass] = await Promise.all([
    pipeline("background", "rgba16float"),
    pipeline("glass", format),
  ]);
  signal.throwIfAborted();
  const buf = device.createBuffer({
    size: uniformSize,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const sampler = device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
  });
  let surface: GPUTexture | undefined;
  let bgGroup: GPUBindGroup | undefined;
  let glassGroup: GPUBindGroup | undefined;

  function resize(width: number, height: number, source: GPUTexture, ink: GPUTexture) {
    if (surface?.width !== width || surface.height !== height) {
      surface?.destroy();
      surface = device.createTexture({
        size: [width, height],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
    }
    const group = (pipe: GPURenderPipeline, page: GPUTexture, extra: GPUBindGroupEntry[] = []) =>
      device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: buf } },
          { binding: 1, resource: page.createView() },
          { binding: 2, resource: sampler },
          ...extra,
        ],
      });
    bgGroup = group(bg, source, [{ binding: 3, resource: ink.createView() }]);
    glassGroup = group(glass, surface, [{ binding: 4, resource: source.createView() }]);
  }

  const data = new ArrayBuffer(uniformSize);
  const f = new Float32Array(data);
  const counts = new Uint32Array(data, 16, 2);

  function render(scene: Scene, dpr: number, target: GPUTexture) {
    const { width, height } = target;
    const optics = opticsFor(scene);
    f.set([width, height, dpr, scene.merge]);
    counts[0] = scene.count;
    counts[1] = 1;
    f.set([optics.shadow, optics.shadowExpand], 6);
    f.set(scene.circles, 8);
    f.fill(0, 72, 136);
    for (let i = 0; i < scene.offsets.length; i += 2) {
      f[72 + i * 2] = scene.offsets[i];
      f[73 + i * 2] = scene.offsets[i + 1];
    }
    f.set(
      [
        optics.thickness,
        optics.distance,
        optics.ior,
        optics.dispersion,
        optics.fresnel,
        optics.fresnelRange,
        optics.fresnelHardness,
        (optics.angle * Math.PI) / 180,
        optics.glare,
        optics.glareRange,
        optics.glareHardness,
        optics.glareConvergence,
        optics.glareOpposite,
        optics.darkWidth,
        optics.darkFactor,
        optics.darkSoftness,
        optics.darkFade,
        optics.darkRange,
      ],
      136,
    );
    f.set(scene.motion, 156);

    if (!surface || !bgGroup || !glassGroup) {
      throw Error("Pipeline not initialized");
    }
    device.queue.writeBuffer(buf, 0, data);
    const enc = device.createCommandEncoder();

    function draw(pipe: GPURenderPipeline, group: GPUBindGroup, texture: GPUTexture) {
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: texture.createView(), loadOp: "clear", storeOp: "store" }],
      });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, group);
      pass.draw(3);
      pass.end();
    }
    draw(bg, bgGroup, surface);
    draw(glass, glassGroup, target);
    device.queue.submit([enc.finish()]);
  }
  return {
    resize,
    render,
    dispose() {
      surface?.destroy();
      buf.destroy();
    },
  };
}
