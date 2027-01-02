import { glsl } from "#lib/effects/glsl.ts";
import { liquidGlass } from "./liquid-glass.ts";

import { surfaceRows, surfaceRowCount, rectangleEnd, galleryStart } from "./params.ts";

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
  let background: vec3f = p[${surfaceRows.background}].rgb;
  let grid: vec3f = mix(background,p[${surfaceRows.border}].rgb,line);
  let pattern: vec3f = mix(grid,p[${surfaceRows.muted}].rgb,mark);
  return mix(background,pattern,.45);
}

${liquidGlass}

fn edgeDistance(pos: vec2f, a: vec2f, b: vec2f) -> vec3f {
  let e: vec2f = b-a;
  let n: vec2f = vec2f(e.y,-e.x)/max(length(e),.001);
  return vec3f(n,dot(pos-a,n));
}
fn galleryLens(pos: vec2f, ab: vec4f, cd: vec4f, base: vec3f) -> vec3f {
  if(length(ab.zw-ab.xy)<1.){return base;}
  var edge: vec3f = edgeDistance(pos,ab.xy,ab.zw);
  var candidate: vec3f = edgeDistance(pos,ab.zw,cd.xy);
  if(candidate.z>edge.z){edge=candidate;}
  candidate=edgeDistance(pos,cd.xy,cd.zw);
  if(candidate.z>edge.z){edge=candidate;}
  candidate=edgeDistance(pos,cd.zw,ab.xy);
  if(candidate.z>edge.z){edge=candidate;}
  return glassEdge(pos,edge.z,edge.xy,10.,base);
}
fn shade(pos: vec2f) -> vec3f {
  var color: vec3f = samplePage(pos);
  for(var i: i32 = ${surfaceRows.firstRectangle};i<${rectangleEnd};i++){
    if(p[i].z>0.){color=lens(pos,p[i],color);}
  }
  for(var j: i32 = ${galleryStart};j<${surfaceRowCount};j+=2){
    color=galleryLens(pos,p[j],p[j+1],color);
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
