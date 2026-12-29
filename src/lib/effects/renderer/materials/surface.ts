import { glsl } from "#lib/effects/glsl.ts";
import { liquidGlass } from "./liquid-glass.ts";

import { surfaceRows, surfaceRowCount } from "./params.ts";

const material = /* wgsl */ `
fn samplePage(pos: vec2f) -> vec3f {
  let size: vec2f = p[${surfaceRows.viewport}].xy;
  if(p[${surfaceRows.viewport}].z+p[${surfaceRows.viewport}].w>0.){return readSource(pos/size);}
  var pitch: f32 = 48.;
  if(size.x<768.){pitch=32.;}
  let q: vec2f = pos-size*.5;
  let d: vec2f = abs(fract((q-.5)/pitch+.5)-.5)*pitch;
  let crossD: vec2f = abs(fract(q/(pitch*4.)+.5)-.5)*pitch*4.;
  let line: f32 = 1.-smoothstep(.2,.8,min(d.x,d.y));
  let mark: f32 = (1.-smoothstep(.2,.8,min(crossD.x,crossD.y)))*step(max(crossD.x,crossD.y),8.);
  return mix(mix(p[${surfaceRows.background}].rgb,p[${surfaceRows.border}].rgb,line),p[${surfaceRows.muted}].rgb,mark);
}

${liquidGlass}

fn shade(pos: vec2f) -> vec3f {
  var color: vec3f = samplePage(pos);
  for(var i: i32 = ${surfaceRows.firstRectangle};i<${surfaceRowCount};i++){
    if(p[i].z>0.){color=lens(pos,p[i],color);}
  }
  return color;
}
`;

export const surfaceGL = /* glsl */ `
uniform vec4 p[${surfaceRowCount}];
uniform sampler2D source;
varying vec2 v;
vec3 readSource(vec2 uv){return texture2D(source,vec2(uv.x,1.-uv.y)).rgb;}
${glsl(material)}
void main(){gl_FragColor=vec4(shade(v*p[${surfaceRows.viewport}].xy),1.);}
`;

export const surfaceGPU = /* wgsl */ `
@group(0) @binding(0) var<uniform> p: array<vec4f,${surfaceRowCount}>;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var linear: sampler;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
  let xy=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  return vec4f(xy[i],0,1);
}
fn readSource(uv: vec2f) -> vec3f {
  return textureSampleLevel(source,linear,uv,0.).rgb;
}
${material}
@fragment fn fs(@builtin(position) pixel:vec4f)->@location(0) vec4f{
  let pos=pixel.xy*p[${surfaceRows.viewport}].xy/vec2f(p[${surfaceRows.background}].w,p[${surfaceRows.border}].w);
  return vec4f(shade(pos),1.);
}`;
