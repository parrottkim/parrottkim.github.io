import { surfaceRows } from "./params.ts";

export const liquidGlass = /* wgsl */ `
fn glassEdge(pos: vec2f, dist: f32, n: vec2f, radius: f32, base: vec3f) -> vec3f {
  if(dist>24.){return base;}
  let day: f32 = clamp((p[${surfaceRows.tint}].r*255.-48.)/200.,0.,1.);

  let gap: f32 = max(dist,0.);
  let ambient: f32 = (.03+.018*n.y)*exp(-gap/mix(9.,6.5,day));
  let contact: f32 = mix(.085,.026,day)*exp(-gap/1.6);
  let outside: vec3f = base*(1.-ambient-contact);
  if(dist>.5){return outside;}

  // 중심선의 불연속을 피하고 색분산 범위를 한 픽셀 이내로 유지한다.
  let bevel: f32 = smoothstep(-min(10.,radius),0.,dist);
  var glass: vec3f = base;
  if(bevel>0.){
    let uv: vec2f = pos-n*(5.2*bevel);
    let spread: vec2f = n*(.065*bevel*bevel);
    glass=vec3f(samplePage(uv-spread).r,samplePage(uv).g,samplePage(uv+spread).b);
  }
  glass=mix(glass,p[${surfaceRows.tint}].rgb,p[${surfaceRows.tint}].a);

  let facing: f32 = dot(n,normalize(mix(vec2f(-.42,.91),vec2f(.28,.96),day)));
  let reflection: f32 = facing*facing*(.91-.09*facing);
  let rim: f32 = 1.-smoothstep(.08,.57,abs(dist+.16));
  let glint: f32 = 1.-smoothstep(.12,1.22,abs(dist+.93));
  let sheen: f32 = exp(-abs(dist+2.2)*.52);
  glass*=1.-rim*(.34-.26*reflection)*(.48+.52*day);
  let specular: f32 = glint*(.16+.64*reflection)+sheen*(.035+.09*reflection);
  let light: vec3f = mix(vec3f(.78,.88,1.),vec3f(1.,.995,.98),day);
  glass=mix(glass,light,specular*(.5+.5*day));
  return mix(glass,outside,smoothstep(-.24,.36,dist));
}
fn lens(pos: vec2f, box: vec4f, base: vec3f) -> vec3f {
  let radius: f32 = min(box.z,box.w);
  let delta: vec2f = pos-box.xy;
  let segment: vec2f = box.zw-radius;
  let radial: vec2f = delta-clamp(delta,-segment,segment);
  let dist: f32 = length(radial)-radius;
  let n: vec2f = radial/max(.001,length(radial));
  return glassEdge(pos,dist,n,radius,base);
}

`;
