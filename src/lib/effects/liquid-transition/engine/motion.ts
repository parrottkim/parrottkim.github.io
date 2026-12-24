import { droplets } from '../config.js';
// All coordinates use the bottom left as origin. The same functions are emitted
// for GLSL and WGSL so both optical passes agree on the moving surface.
export function motionShader(wgsl = false) {
  const { rain, dissolve } = droplets;
  const code = `
// Fractional hashes stay identical when the playhead is scrubbed in reverse.
float grain(float id){
  float seed=${wgsl ? 'u.circles[0].x' : 'u_circles[0].x'};
  float f=fract(id*0.1031+0.47+seed);
  return fract(f*(f+7.13)*3.17);
}
float rainDrop(vec2 pos,float pitch,float col,float row,float rows,float dy,float speed,float elapsed,float interval){
  if(row<0.0 || row>=rows){return 1.0;}
  // The lattice only indexes candidates. Each drop has its own trajectory.
  float key=grain(11.0*col+7.0*row+0.37*row*col);
  float delay=0.80*(grain(key*71.0+row)-0.5)*interval;
  float age=elapsed-row*interval-delay;
  float settle=smoothstep(0.0,0.10,age);
  float radius=mix((mix(${rain.minRadius.toFixed(6)},${rain.maxRadius.toFixed(6)},key))*dy,0.51*length(vec2(pitch,dy)),settle);
  float drift=0.68*(grain(53.0*key+col)-0.5)*(1.0-settle);
  vec2 center=vec2((col+0.5+drift)*pitch,(row+0.5)*dy+max(0.0,-age)*speed);
  float dist=length(pos-center)-radius;
  // Only deepen the interior after the disc covers its entire cell.
  return mix(dist,-pitch,smoothstep(0.97,1.0,settle)*(1.0-smoothstep(-0.012*pitch,0.0,dist)));
}
// Bottom-up coordinates. Each row falls until its own landing time.
// Invert both branches of the trajectory to find the row at this pixel.
float stream(vec2 pos, float pitch, float time,float col){
  if(col<0.0){return 1.0;}
  float lane=grain(col);
  float rows=ceil(1.0/pitch);
  float dy=1.0/rows;
  float speed=3.55+1.05*lane;
  float first=max(0.31+0.054*grain(col*3.0),(1.0+0.5*dy)/speed+0.4*dy*0.59);
  float interval=(0.90-first)*dy;
  float spacing=dy+speed*interval;
  float falling=(pos.y+speed*(time-first+0.5*interval))/spacing;
  float row=max(0.0,floor(min(pos.y/dy,falling)));
  float elapsed=time-first;
  float d=rainDrop(pos,pitch,col,row,rows,dy,speed,elapsed,interval);
  float below=rainDrop(pos,pitch,col,row-1.0,rows,dy,speed,elapsed,interval);
  float above=rainDrop(pos,pitch,col,row+1.0,rows,dy,speed,elapsed,interval);
  return min(d,min(above,below));
}
// Each fragment erodes in place as the release travels down through the rows.
float bead(vec2 pos,vec4 m,float row,float col,float stagger){
  float pitch=m.w;
  if(col<0.0 || (col-stagger)*pitch>=m.z){return 1.0;}
  vec2 center=vec2(col+0.5-stagger,row+0.5)*pitch;
  float variation=grain(row*13.0+col*5.0);
  float order=clamp(center.y,0.0,1.0);
  float start=0.46*order+0.18*variation;
  float release=smoothstep(start,start+0.36,m.y);
  float radius=pitch*${dissolve.radius.toFixed(6)}*(1.0-release);
  vec2 jitter=vec2(grain(col*19.0+row*3.0),grain(row*17.0+col*11.0))-vec2(0.5);
  vec2 drift=jitter*0.66*pitch*release;
  float dist=length(pos-center-drift)-radius;
  float interior=(1.0-smoothstep(0.0,0.018,release))*(1.0-smoothstep(-0.012*pitch,0.0,dist));
  return mix(dist,-pitch,interior)
    +pitch*5.0*smoothstep(0.97,1.0,release);
}
float dissolveRow(vec2 pos,vec4 m,float row){
  if(row<0.0 || row*m.w>=1.0){return 1.0;}
  float stagger=grain(row+3.0);
  float col=floor(pos.x/m.w+stagger-0.5);
  return min(bead(pos,m,row,col,stagger),bead(pos,m,row,col+1.0,stagger));
}
float dissolve(vec2 pos,vec4 m){
  float row=floor(pos.y/m.w);
  float neighbors=min(dissolveRow(pos,m,row-1.0),dissolveRow(pos,m,row+1.0));
  return min(dissolveRow(pos,m,row),neighbors);
}
// Treat the two pages as one strip. A single inverse projection keeps
// their shared edge continuous and pins the four viewport boundaries.
vec2 lensUV(vec2 uv, vec4 m){
  vec2 q=uv-vec2(0.5);
  vec2 edge=vec2(1.0)-4.0*q*q;
  float stretch=1.0+m.w*edge.x*edge.y;
  return vec2(0.5)+q*stretch+vec2(m.y,0.0);
}
float sheet(vec2 p, vec4 m){
  float a=m.z;
  float t=m.w;
  float unit=min(1.0,a);
  float amp=sin(3.14159265*t);
  if(m.x==4.0){
    float col=floor(p.x/m.w-0.5);
    float left=stream(p,m.w,m.y,col);
    if((col+1.0)*m.w>=a){return left;}
    return min(left,stream(p,m.w,m.y,col+1.0));
  }
  if(m.x==5.0){
    return dissolve(vec2(p.x,1.0-p.y),m);
  }
  if(m.x==7.0){
    vec2 center=vec2(a,1.0)*0.5;
    vec2 extent=center*m.y+vec2(m.w);
    vec2 q=abs(p-center)-extent+vec2(m.w);
    return length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-m.w;
  }
  if(m.x==1.0){
    float pad=0.08*unit*smoothstep(0.80,1.0,m.y);
    vec2 q=vec2(abs(p.x-0.5*a)-0.5*a-pad,p.y-m.y)+vec2(m.w);
    return length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-m.w;
  }
  if(m.x==2.0){
    float bend=0.016*sin(p.y*4.2-1.6*m.y);
    return p.x-mix(-0.055*unit,a+0.055*unit,t)-unit*amp*bend;
  }
  return 10.0;
}
`;
  if (!wgsl) return code;
  return code
    .replace(
      'vec2 lensUV(vec2 uv, vec4 m)',
      'fn lensUV(uv: vec2f, m: vec4f) -> vec2f',
    )
    .replace(/float (\w+)\(([^)]*)\)\{/g, (_, name: string, args: string) => {
      const params = args.split(',').map((arg) => {
        const [type, id] = arg.trim().split(' ');
        return id + ': ' + (type === 'float' ? 'f32' : type + 'f');
      });
      return 'fn ' + name + '(' + params.join(', ') + ') -> f32 {';
    })
    .replace(/\b(?:float|vec2) (\w+)=/g, 'let $1 = ')
    .replaceAll('vec2(', 'vec2f(');
}
