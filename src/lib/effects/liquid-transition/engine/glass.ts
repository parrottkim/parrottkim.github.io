import { glsl } from "#lib/effects/glsl.ts";
import { motionShader } from "./motion.ts";

// WebGPU의 텍스처 읽기와 프래그먼트 입력을 제외하면 위쪽이 양의 Y축이다.
const field = /* wgsl */ `
fn field(p: vec2f) -> f32 {
  var d: f32 = sheet(p,u.motion);
  for (var i: u32 = 0u; i<u.count; i++) {
    let c: vec4f = u.circles[i];
    if (c.z<=0.0) {continue;}
    let v: f32 = length(p-c.xy) - c.z;
    let k: f32 = max(u.merge, 0.000001);
    let h: f32 = saturate(0.5 + 0.5*(v-d)/k);
    d = mix(v,d,h) - k*h*(1.0-h);
  }
  return d;
}

`;

const background = /* wgsl */ `
fn backgroundAt(uv: vec2f) -> vec4f {
  let p: vec2f = uv * u.size / u.size.y;
  if (u.motion.x==6.0) {
    let q: vec2f = lensUV(uv,u.motion);
    if (q.x < 0.0) { return readInk(q+vec2f(1.0,0.0)); }
    if (q.x < 1.0) { return vec4f(readPage(q),1.0); }
    return readInk(q-vec2f(1.0,0.0));
  }
  var paper: vec3f = readPage(uv);
  if (u.breakup != 0u) {
    var nearest: f32 = 10.0;
    var shift: vec2f = vec2f(0);
    for (var i: u32 = 0u; i<u.count; i++) {
      let c: vec4f = u.circles[i];
      let dist: f32 = length(p-c.xy)-c.z;
      shift = mix(shift,u.offsets[i].xy,smoothstep(-u.merge,u.merge,nearest-dist));
      nearest = min(nearest,dist);
    }
    var q: vec2f = uv - shift * u.size.y / u.size;
    let scale: f32 = u.circles[0].w;
    if (scale>0.0) { q = (q-0.5)/scale+0.5; }
    let layer: vec4f = readInk(q);
    if (scale<=0.0 || max(abs(q.x-0.5),abs(q.y-0.5))<=0.5) {
      paper = mix(paper,layer.rgb,layer.a);
    }
  }
  let height: f32 = u.size.y / u.dpr;
  let shadowDistance: f32 = field(p + vec2f(0,10.0/height)) * height;
  let shadow: f32 = 0.6 * u.shadow * exp(-abs(shadowDistance)/u.shadowExpand);
  return vec4f(paper - vec3f(shadow),1);
}

`;

const glass = /* wgsl */ `
// D65 Lab 공간에서 a,b 벡터의 길이만 바꾸면 색상이 유지된다.
const WHITE: vec3f = vec3f(0.95045592705,1,1.08905775076);
fn highlight(rgb: vec3f, strength: f32) -> vec3f {
  let linear: vec3f = chooseRGB(rgb/12.92, pow(max((rgb+0.055)/1.055,vec3f(0)),vec3f(2.4)),rgb,0.04045);
  let xyz: vec3f = linear * mat3x3f(
    0.4124,0.3576,0.1805, 0.2126,0.7152,0.0722, 0.0193,0.1192,0.9505
  ) / WHITE;
  let f: vec3f = chooseRGB(7.787037*xyz+0.13793103448, pow(max(xyz,vec3f(0)),vec3f(1.0/3.0)), xyz,0.00885645167);
  let l: f32 = clamp(116.0*f.y-16.0+150.0*strength,0.0,120.0);
  let ab: vec2f = vec2f(500.0*(f.x-f.y),200.0*(f.y-f.z));
  let chroma: f32 = length(ab);
  var hue: vec2f = vec2f(1,0);
  if (chroma>1e-8) { hue = ab/chroma; }
  let lifted: vec2f = hue * (chroma+30.0*strength);
  let v: vec3f = vec3f((l+16.0)/116.0) + vec3f(lifted.x/500.0,0,-lifted.y/200.0);
  let result: vec3f = WHITE * chooseRGB(0.12841854934*(v-0.137931034),v*v*v,v,0.206897);
  let color: vec3f = result * mat3x3f(
    3.2406255,-1.537208,-0.4986286, -0.9689307,1.8757561,0.0415175, 0.0557101,-0.2040211,1.0569959
  );
  return chooseRGB(12.92*color,1.055*pow(max(color,vec3f(0)),vec3f(1.0/2.4))-0.055,color,0.0031308);
}
fn falloff(px: f32, span: f32, hardness: f32) -> f32 {
  let scale: f32 = 500.0/span;
  return pow(saturate(1.0+px/1500.0*scale*scale+hardness),5.0);
}
fn refractPage(p: vec2f, uv: vec2f, px: f32) -> vec3f {
  // 고밀도 화면에서 반사가 약해지지 않도록 CSS 픽셀 단위로 기울기를 구한다.
  let height: f32 = u.size.y/u.dpr;
  let dx: vec2f = vec2f(1.0/height,0);
  let dy: vec2f = dx.yx;
  let n: vec2f = 0.5 * height * vec2f(field(p+dx)-field(p-dx),field(p+dy)-field(p-dy));
  let x: f32 = 1.0+px/u.thickness;
  let incident: f32 = saturate(x*x);
  let bend: f32 = tan(asin(incident)-asin(incident/u.ior));
  // 기존 굴절 변위는 CSS 픽셀 기준 2 × 707.106781이다.
  let off: vec2f = -n * bend * u.distance * 1414.213562 * u.dpr / u.size;
  let spread: f32 = 0.02*u.dispersion;
  let pixel: vec3f = vec3f(readPage(uv+off*(1.0+spread)).r,readPage(uv+off).g,readPage(uv+off*(1.0-spread)).b);
  let fresnel: f32 = falloff(px,u.fresnelRange,u.fresnelHardness);
  let color: vec3f = mix(pixel,vec3f(1),fresnel*u.fresnel*0.7*length(n));
  var angle: f32 = 0.0;
  if (dot(n,n)>1e-12) { angle = atan2(n.y,n.x); }
  if (angle<0.0) { angle += 2.0*PI; }
  let phase: f32 = (angle-PI/4.0+u.angle)*2.0;
  let farSide: bool = (phase>1.5*PI && phase<3.5*PI) || phase< -0.5*PI;
  var gain: f32 = 1.2*u.glare;
  if (farSide) { gain *= u.opposite; }
  let power: f32 = saturate(pow(max(0.0,(0.5+0.5*sin(phase))*gain),0.1+2.0*u.convergence));
  let strength: f32 = power * falloff(px,u.glareRange,u.glareHardness);
  return mix(color,highlight(pixel,strength),strength*length(n));
}

fn glassAt(uv: vec2f) -> vec4f {
  let p: vec2f = uv*u.size/u.size.y;
  let d: f32 = field(p);
  let px: f32 = d*u.size.y/u.dpr;
  let g: vec2f = gradient(d);
  let grad: f32 = max(length(g),1e-6);
  let base: vec3f = readPage(uv);
  var color: vec3f = base;
  if (px<1.0 && px> -u.thickness) {
    color = refractPage(p,uv,px);
    let angle: f32 = 2.0*u.angle;
    let phase: vec2f = vec2f(g.x*g.x-g.y*g.y,2.0*g.x*g.y)/max(dot(g,g),1e-12);
    let signal: f32 = dot(phase,vec2f(cos(angle),-sin(angle)));
    let progress: f32 = acos(clamp(signal,-1.0,1.0))/PI;
    let fade: f32 = max(u.darkRange*u.darkFade,0.01/u.dpr);
    let shade: f32 = 1.0-smoothstep(max(0.0,u.darkRange-fade),max(u.darkRange,1e-5),progress);
    let softness: f32 = max(u.darkSoftness,0.5/u.dpr);
    let depth: f32 = max(-d/(grad*u.dpr),0.0);
    let edge: f32 = 1.0-smoothstep(max(0.0,u.darkWidth-softness),u.darkWidth+softness,depth);
    color *= 1.0-u.darkFactor*shade*edge;
    color = mix(color,base,smoothstep(-1.0,1.0,px));
  }
  if (u.breakup == 0u) { return vec4f(color,1); }
  let mask: f32 = 1.0-smoothstep(-0.5*grad,0.5*grad,d);
  let shadow: f32 = u.shadow*0.48*exp(-max(0.0,px)/12.0);
  return vec4f(mix(readPlain(uv)*(1.0-shadow),color,mask),1);
}
`;

export function wgslPasses() {
  return /* wgsl */ `
${motionShader(true)}
fn gradient(d: f32) -> vec2f { return vec2f(dpdx(d),-dpdy(d)); }
fn chooseRGB(a: vec3f,b: vec3f,v: vec3f,threshold: f32) -> vec3f {
  return select(a,b,v>vec3f(threshold));
}
fn readInk(uv: vec2f) -> vec4f {
  return textureSampleLevel(ink,linearSampler,flip(uv),0.0);
}
@group(0) @binding(4) var plain: texture_2d<f32>;
fn readPlain(uv: vec2f) -> vec3f {
  return textureSampleLevel(plain,linearSampler,flip(uv),0.0).rgb;
}
${field}
${background}
${glass}
@fragment fn background(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return backgroundAt(flip(pos.xy/u.size));
}
@fragment fn glass(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return glassAt(flip(pos.xy/u.size));
}
`;
}

export function glslPass(pass: "background" | "glass") {
  return /* glsl */ `
uniform highp sampler2D page, ink, plain;
struct Params {
  vec2 size;
  float dpr, merge;
  uint count, breakup;
  float shadow, shadowExpand;
  vec4 circles[16];
  vec2 offsets[16];
  float thickness, distance, ior, dispersion;
  float fresnel, fresnelRange, fresnelHardness, angle;
  float glare, glareRange, glareHardness, convergence, opposite;
  float darkWidth, darkFactor, darkSoftness, darkFade, darkRange;
  vec4 motion;
};
uniform Params u;
const float PI = 3.141592653589793;
float saturate(float x) { return clamp(x,0.0,1.0); }
vec2 gradient(float d) { return vec2(dFdx(d),dFdy(d)); }
vec3 chooseRGB(vec3 a,vec3 b,vec3 v,float threshold) {
  return mix(a,b,greaterThan(v,vec3(threshold)));
}
vec3 readPage(vec2 uv) { return textureLod(page,uv,0.0).rgb; }
vec4 readInk(vec2 uv) { return textureLod(ink,uv,0.0); }
vec3 readPlain(vec2 uv) { return textureLod(plain,uv,0.0).rgb; }
${motionShader().replaceAll("u_circles", "u.circles")}
${glsl(field)}
${glsl(pass === "background" ? background : glass)}
void main() { gl_FragColor = ${pass}At(gl_FragCoord.xy/u.size); }
`;
}
