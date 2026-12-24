/// <reference types="@webgpu/types" />
import type { RenderScene, Optics } from './types.js';
import { motionShader } from './motion.js';
// Match Studio's background and STEP 9 glass passes. Keep screen coordinates
// Y-up until sampling a WebGPU texture, whose origin is at the top left.
export const glassShader = /* wgsl */ `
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
${motionShader(true)}
fn field(p: vec2f) -> f32 {
  var d = sheet(p,u.motion);
  for (var i=0u; i<u.count; i++) {
    let c = u.circles[i];
    if (c.z<=0.0) {continue;}
    let v = length(p-c.xy) - c.z;
    let k = max(u.merge, 0.000001);
    let h = saturate(0.5 + 0.5*(v-d)/k);
    d = mix(v,d,h) - k*h*(1.0-h);
  }
  return d;
}

@fragment fn background(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = flip(pos.xy / u.size);
  let p = uv * u.size / u.size.y;
  if (u.motion.x==6.0) {
    let q = lensUV(uv,u.motion);
    if (q.x < 0.0) { return textureSampleLevel(ink,linearSampler,flip(q+vec2f(1.0,0.0)),0.0); }
    if (q.x < 1.0) { return vec4f(readPage(q),1.0); }
    return textureSampleLevel(ink,linearSampler,flip(q-vec2f(1.0,0.0)),0.0);
  }
  var paper = readPage(uv);
  if (u.breakup != 0u) {
    var nearest = 10.0;
    var shift = vec2f(0);
    for (var i=0u; i<u.count; i++) {
      let c = u.circles[i];
      let dist = length(p-c.xy)-c.z;
      shift = mix(shift,u.offsets[i].xy,smoothstep(-u.merge,u.merge,nearest-dist));
      nearest = min(nearest,dist);
    }
    var q = uv - shift * u.size.y / u.size;
    let scale = u.circles[0].w;
    if (scale>0.0) { q = (q-0.5)/scale+0.5; }
    let layer = textureSampleLevel(ink,linearSampler,flip(q),0.0);
    if (scale<=0.0 || all(abs(q-0.5)<=vec2f(0.5))) {
      paper = mix(paper,layer.rgb,layer.a);
    }
  }
  let height = u.size.y / u.dpr;
  let shadowDistance = field(p + vec2f(0,10.0/height)) * height;
  let shadow = 0.6 * u.shadow * exp(-abs(shadowDistance)/u.shadowExpand);
  return vec4f(paper - vec3f(shadow),1);
}

// D65 Lab. Increasing chroma scales the a,b vector without changing hue.
const WHITE = vec3f(0.95045592705,1,1.08905775076);
fn highlight(rgb: vec3f, strength: f32) -> vec3f {
  let linear = select(rgb/12.92, pow(max((rgb+0.055)/1.055,vec3f(0)),vec3f(2.4)),rgb>vec3f(0.04045));
  let xyz = linear * mat3x3f(
    0.4124,0.3576,0.1805, 0.2126,0.7152,0.0722, 0.0193,0.1192,0.9505
  ) / WHITE;
  let f = select(7.787037*xyz+0.13793103448, pow(max(xyz,vec3f(0)),vec3f(1.0/3.0)), xyz>vec3f(0.00885645167));
  let l = clamp(116.0*f.y-16.0+150.0*strength,0.0,120.0);
  let ab = vec2f(500.0*(f.x-f.y),200.0*(f.y-f.z));
  let chroma = length(ab);
  let hue = select(vec2f(1,0), ab/max(chroma,1e-8), chroma>1e-8);
  let lifted = hue * (chroma+30.0*strength);
  let v = vec3f((l+16.0)/116.0) + vec3f(lifted.x/500.0,0,-lifted.y/200.0);
  let result = WHITE * select(0.12841854934*(v-0.137931034),v*v*v,v>vec3f(0.206897));
  let color = result * mat3x3f(
    3.2406255,-1.537208,-0.4986286, -0.9689307,1.8757561,0.0415175, 0.0557101,-0.2040211,1.0569959
  );
  return select(12.92*color,1.055*pow(max(color,vec3f(0)),vec3f(1.0/2.4))-0.055,color>vec3f(0.0031308));
}
fn falloff(px: f32, span: f32, hardness: f32) -> f32 {
  let scale = 500.0/span;
  return pow(saturate(1.0+px/1500.0*scale*scale+hardness),5.0);
}
fn refractPage(p: vec2f, uv: vec2f, px: f32) -> vec3f {
  let dx = vec2f(1.0/u.size.y,0);
  let dy = dx.yx;
  // Studio uses a scaled central difference, not a unit-length normal.
  let n = 707.106781 * vec2f(field(p+dx)-field(p-dx),field(p+dy)-field(p-dy));
  let x = 1.0+px/u.thickness;
  let incident = saturate(x*x);
  let bend = tan(asin(incident)-asin(incident/u.ior));
  let off = -n * bend * u.distance * u.dpr * u.size.y / u.size;
  let spread = 0.02*u.dispersion;
  let pixel = vec3f(readPage(uv+off*(1.0+spread)).r,readPage(uv+off).g,readPage(uv+off*(1.0-spread)).b);
  let fresnel = falloff(px,u.fresnelRange,u.fresnelHardness);
  let color = mix(pixel,vec3f(1),fresnel*u.fresnel*0.7*length(n));
  var angle = 0.0;
  if (dot(n,n)>1e-12) { angle = atan2(n.y,n.x); }
  if (angle<0.0) { angle += 2.0*PI; }
  let phase = (angle-PI/4.0+u.angle)*2.0;
  let farSide = (phase>1.5*PI && phase<3.5*PI) || phase< -0.5*PI;
  let gain = 1.2*select(1.0,u.opposite,farSide)*u.glare;
  let power = saturate(pow(max(0.0,(0.5+0.5*sin(phase))*gain),0.1+2.0*u.convergence));
  let strength = power * falloff(px,u.glareRange,u.glareHardness);
  return mix(color,highlight(pixel,strength),strength*length(n));
}

@fragment fn glass(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = flip(pos.xy/u.size);
  let p = uv*u.size/u.size.y;
  let d = field(p);
  let px = d*u.size.y/u.dpr;
  let g = vec2f(dpdx(d),-dpdy(d));
  let grad = max(length(g),1e-6);
  let base = readPage(uv);
  var color = base;
  if (d<0.001 && px> -u.thickness) {
    color = refractPage(p,uv,px);
    let angle = 2.0*u.angle;
    let phase = vec2f(g.x*g.x-g.y*g.y,2.0*g.x*g.y)/max(dot(g,g),1e-12);
    let signal = dot(phase,vec2f(cos(angle),-sin(angle)));
    let progress = acos(clamp(signal,-1.0,1.0))/PI;
    let fade = max(u.darkRange*u.darkFade,0.01/u.dpr);
    let shade = 1.0-smoothstep(max(0.0,u.darkRange-fade),max(u.darkRange,1e-5),progress);
    let softness = max(u.darkSoftness,0.5/u.dpr);
    let depth = max(-d/(grad*u.dpr),0.0);
    let edge = 1.0-smoothstep(max(0.0,u.darkWidth-softness),u.darkWidth+softness,depth);
    color *= 1.0-u.darkFactor*shade*edge;
    color = mix(color,base,smoothstep(-0.001,0.001,d));
  }
  if (u.breakup == 0u) { return vec4f(color,1); }
  let mask = 1.0-smoothstep(-0.5*grad,0.5*grad,d);
  let shadow = u.shadow*0.48*exp(-max(0.0,px)/12.0);
  return vec4f(color*mask,mask+(1.0-mask)*shadow);
}
`;

// Two floats of padding align motion to a 16-byte boundary.
export const uniformSize = 640;
export function frameData(width: number, height: number, dpr: number, scene: RenderScene, optics: Optics) {
  const data = new ArrayBuffer(uniformSize);
  const f = new Float32Array(data);
  f.set([width, height, dpr, scene.merge]);
  new Uint32Array(data).set([scene.count, +scene.breakup], 4);
  f.set([optics.shadow, optics.shadowExpand], 6);
  f.set(scene.circles, 8);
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
  return data;
}

export async function createGlassPipeline(device: GPUDevice, format: GPUTextureFormat) {
  const module = device.createShaderModule({ code: glassShader });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === 'error');
  if (errors.length) throw Error(errors.map((m) => m.message).join('\n'));
  const pipeline = (entryPoint: string, format: GPUTextureFormat) =>
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint, targets: [{ format }] },
    });
  const [bg, glass] = await Promise.all([
    pipeline('background', 'rgba16float'),
    pipeline('glass', format),
  ]);
  const buf = device.createBuffer({
    size: uniformSize,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
  });
  let surface: GPUTexture | undefined, bgGroup: GPUBindGroup | undefined, glassGroup: GPUBindGroup | undefined;
  function resize(width: number, height: number, source: GPUTexture, ink: GPUTexture) {
    surface?.destroy();
    surface = device.createTexture({
      size: [width, height],
      format: 'rgba16float',
      usage:
        GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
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
    glassGroup = group(glass, surface);
  }
  function render(data: ArrayBuffer, target: GPUTexture) {
    if (!surface || !bgGroup || !glassGroup) throw Error('Pipeline not initialized');
    device.queue.writeBuffer(buf, 0, data);
    const enc = device.createCommandEncoder();
    function draw(pipe: GPURenderPipeline, group: GPUBindGroup, texture: GPUTexture) {
      const pass = enc.beginRenderPass({
        colorAttachments: [
          { view: texture.createView(), loadOp: 'clear', storeOp: 'store' },
        ],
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
