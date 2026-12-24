import { glass } from '../config.js';
import type { Scene } from '../motion/scene.js';
import type { Renderer } from '../modes.js';
import type { RenderBackend } from './types.js';
import {
  drawSheet,
  drawDrop,
  createCanvasLens,
} from './canvas-motion.js';
import { motionShader } from './motion.js';
import { Studio, defaults } from './studio.js';
import { createGlassPipeline, frameData } from './webgpu.js';

export function opticsFor(w: number, h: number, s: Scene) {
  return {
    ...defaults,
    glare: defaults.glare * (1.1 - 0.5 * glass.roughness),
    shadow: defaults.shadow * s.shadow,
    thickness: Math.max(0.01, Math.min(defaults.thickness, Math.min(w, h) * glass.thickness.maxRatio)),
  };
}

const common = `
uniform vec4 u_motion;
${motionShader()}
float field(vec2 p) {
  float d=sheet(p,u_motion);
  for(int i=0; i<16; i++) {
    if(i>=u_count)break;
    vec4 c=u_circles[i];
    if(c.z<=0.0)continue;
    float v=length(p-c.xy)-c.z;
    float k=max(u_merge,.000001);
    float h=clamp(.5+.5*(v-d)/k,0.,1.);
    d=mix(v,d,h)-k*h*(1.-h);
  }
  return d;
}
`;
const frag = `
precision highp float;
uniform sampler2D u_tex,u_ink;
uniform vec2 u_offsets[16];
uniform float u_shadow;
uniform vec4 u_optics; // thickness, IOR, distance, dispersion
uniform vec3 u_reflection; // fresnel, glare, roughness
uniform bool u_breakup;
uniform vec2 u_size;
uniform float u_dpr,u_merge;
uniform int u_count;
uniform vec4 u_circles[16];
${common}
vec2 shift;
vec3 readPage(vec2 uv) {
  if(u_motion.x==6.0){
    vec2 q=lensUV(uv,u_motion);
    if(q.x<0.0) return texture2D(u_ink,q+vec2(1.0,0.0)).rgb;
    if(q.x<1.0) return texture2D(u_tex,q).rgb;
    return texture2D(u_ink,q-vec2(1.0,0.0)).rgb;
  }
  vec3 paper=texture2D(u_tex,uv).rgb;
  if(!u_breakup)return paper;
  vec2 q=uv-shift;
  float scale=u_circles[0].w;
  if(scale>0.0)q=(q-0.5)/scale+0.5;
  vec4 ink=texture2D(u_ink,q);
  if(scale>0.0 && any(greaterThan(abs(q-0.5),vec2(0.5))))return paper;
  return mix(paper,ink.rgb,ink.a);
}
void main() {
  vec2 uv=gl_FragCoord.xy/u_size;
  vec2 p=gl_FragCoord.xy/u_size.y;
  float d=field(p);
  float px=d*u_size.y/u_dpr;
  shift=vec2(0.);
  if(u_breakup) {
    float nearest=10.;
    for(int i=0; i<16; i++) {
      if(i>=u_count)break;
      vec4 c=u_circles[i];
      float dist=length(p-c.xy)-c.z;
      shift=mix(shift,u_offsets[i],smoothstep(-u_merge,u_merge,nearest-dist));
      nearest=min(nearest,dist);
    }
    shift.x*=u_size.y/u_size.x;
  }
  vec3 base=readPage(uv);
  float shadow=exp(-abs(px)/25.)*.09*u_shadow;
  base-=shadow;
  if(px<1.&&px> -u_optics.x) {
    float e=1./u_size.y;
    vec2 n=vec2(field(p+vec2(e,0.))-field(p-vec2(e,0.)),field(p+vec2(0.,e))-field(p-vec2(0.,e)));
    n/=max(length(n),.00001);
    float a=asin(clamp(pow(1.+px/u_optics.x,2.),0.,.9999));
    float b=asin(sin(a)/u_optics.y);
    vec2 off=-n*tan(a-b)*u_optics.z*vec2(u_size.y/u_size.x,1.);
    vec3 c=vec3(readPage(uv+off*(1.+.005*u_optics.w)).r,readPage(uv+off).g,readPage(uv+off*(1.-.005*u_optics.w)).b);
    float rim=pow(clamp(1.+px/u_optics.x,0.,1.),5.);
    c=mix(c,vec3(1.),rim*(.7*u_reflection.x+.72222*u_reflection.y*pow(.5+.5*dot(n,normalize(vec2(-1.,1.))),2.4-2.*u_reflection.z)));
    base=mix(base,c,1.-smoothstep(-1.,1.,px));
  }
  float mask=u_breakup?1.-smoothstep(-.5,.5,px*u_dpr):1.;
  gl_FragColor=vec4(base*mask,mask+(1.-mask)*shadow);
}
`;
export async function createBackend(name: Renderer, canvas: HTMLCanvasElement, lost: () => void): Promise<RenderBackend> {
  if (name === 'WebGL2') {
    const e = new Studio(canvas),
      gl = e.gl;
    for (const name of ['bgPass', 'mainPass']) {
      const p = e.renderer.passes.get(name)!.program;
      for (const [key, type, arr] of [
        ['u_circles', gl.FLOAT_VEC4, { size: 16 }],
        ['u_count', gl.INT, false],
      ] as const) {
        const loc = gl.getUniformLocation(p.program, key + (arr ? '[0]' : ''));
        if (loc !== null)
          p.uniforms.set(key, {
            location: loc,
            type,
            value: null,
            isArray: arr,
          });
      }
    }
    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      lost();
    });
    return {
      limit: Math.min(
        gl.getParameter(gl.MAX_TEXTURE_SIZE),
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      ),
      render(w, h, d, s, src, rev) {
        if (s.breakup && rev !== e.revision) e.setInk(s.ink);
        e.render(
          w,
          h,
          d,
          w / 2,
          h / 2,
          {
            ...opticsFor(w, h, s),
            motion: s.motion,
            circles: s.circles,
            count: s.count,
            merge: s.merge,
            breakup: s.breakup,
            offsets: s.offsets,
          },
          src,
          rev,
        );
        if (e.error || gl.getError()) throw Error('WebGL2 render error');
      },
      dispose() {
        e.dispose();
      },
    };
  }
  if (name === 'WebGPU') {
    if (!navigator.gpu) throw Error('WebGPU unavailable');
    const a = await navigator.gpu.requestAdapter();
    if (!a) throw Error('No adapter');
    const d = await a.requestDevice();
    try {
      const ctx = canvas.getContext('webgpu') as GPUCanvasContext | null;
      if (!ctx) throw Error('No context');
      const format = navigator.gpu.getPreferredCanvasFormat();
      ctx.configure({ device: d, format, alphaMode: 'premultiplied' });
      const pipeline = await createGlassPipeline(d, format);
      let tex: GPUTexture | undefined,
        ink: GPUTexture | undefined,
        key = '',
        last = -1,
        dead = false;
      d.lost.then(() => {
        if (!dead) lost();
      });
      d.addEventListener('uncapturederror', () => {
        if (!dead) lost();
      });
      return {
        limit: d.limits.maxTextureDimension2D,
        render(w, h, r, s, src, rev) {
          const W = src.width,
            H = src.height,
            k = W + ',' + H;
          if (k !== key) {
            canvas.width = W;
            canvas.height = H;
            tex?.destroy();
            ink?.destroy();
            const makeTexture = () =>
              d.createTexture({
                size: [W, H],
                format: 'rgba8unorm',
                usage:
                  GPUTextureUsage.TEXTURE_BINDING |
                  GPUTextureUsage.COPY_DST |
                  GPUTextureUsage.RENDER_ATTACHMENT,
              });
            tex = makeTexture();
            ink = makeTexture();
            pipeline.resize(W, H, tex, ink);
            key = k;
            last = -1;
          }
          if (!tex || !ink) throw Error("Textures not initialized");
          if (last !== rev) {
            d.queue.copyExternalImageToTexture(
              { source: src },
              { texture: tex },
              [W, H],
            );
            if (s.breakup)
              d.queue.copyExternalImageToTexture(
                { source: s.ink },
                { texture: ink },
                [W, H],
              );
            last = rev;
          }
          pipeline.render(
            frameData(W, H, r, s, opticsFor(w, h, s)),
            ctx.getCurrentTexture(),
          );
        },
        dispose() {
          dead = true;
          tex?.destroy();
          ink?.destroy();
          pipeline.dispose();
          ctx.unconfigure();
          d.destroy();
        },
      };
    } catch (e) {
      d.destroy();
      throw e;
    }
  }
  if (name === 'WebGL1') {
    const context = canvas.getContext('webgl');
    if (!context) throw Error('WebGL1 unavailable');
    const g = context;
    function shader(type: number, code: string) {
      const s = g.createShader(type);
      if (!s) throw Error('Shader allocation failed');
      g.shaderSource(s, code);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS))
        throw Error(g.getShaderInfoLog(s) ?? undefined);
      return s;
    }
    const vs = shader(
        g.VERTEX_SHADER,
        'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}',
      ),
      fs = shader(g.FRAGMENT_SHADER, frag),
      pr = g.createProgram();
    if (!pr) throw Error('Program allocation failed');
    g.attachShader(pr, vs);
    g.attachShader(pr, fs);
    g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS))
      throw Error(g.getProgramInfoLog(pr) ?? undefined);
    g.useProgram(pr);
    const b = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, b);
    g.bufferData(
      g.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      g.STATIC_DRAW,
    );
    const p = g.getAttribLocation(pr, 'p');
    g.enableVertexAttribArray(p);
    g.vertexAttribPointer(p, 2, g.FLOAT, false, 0, 0);
    function makeTexture() {
      const t = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, t);
      for (const [k, v] of [
        [g.TEXTURE_MIN_FILTER, g.LINEAR],
        [g.TEXTURE_MAG_FILTER, g.LINEAR],
        [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
        [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
      ])
        g.texParameteri(g.TEXTURE_2D, k, v);
      return t;
    }
    const t = makeTexture(),
      ink = makeTexture();
    g.uniform1i(g.getUniformLocation(pr, 'u_ink'), 1);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, ink);
    g.texImage2D(
      g.TEXTURE_2D,
      0,
      g.RGBA,
      1,
      1,
      0,
      g.RGBA,
      g.UNSIGNED_BYTE,
      null,
    );
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, t);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
    const loc = (n: string) => g.getUniformLocation(pr, n);
    let last = -1;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      lost();
    });
    return {
      limit: Math.min(
        g.getParameter(g.MAX_TEXTURE_SIZE),
        g.getParameter(g.MAX_RENDERBUFFER_SIZE),
      ),
      render(w, h, r, s, src, rev) {
        if (canvas.width !== src.width || canvas.height !== src.height) {
          canvas.width = src.width;
          canvas.height = src.height;
        }
        g.viewport(0, 0, src.width, src.height);
        if (last !== rev) {
          g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
          if (s.breakup) {
            g.activeTexture(g.TEXTURE1);
            g.texImage2D(
              g.TEXTURE_2D,
              0,
              g.RGBA,
              g.RGBA,
              g.UNSIGNED_BYTE,
              s.ink,
            );
            g.activeTexture(g.TEXTURE0);
          }
          last = rev;
        }
        g.uniform1i(loc('u_breakup'), +s.breakup);
        g.uniform4fv(loc('u_motion'), s.motion);
        const optics = opticsFor(w, h, s);
        g.uniform4f(loc('u_optics'), optics.thickness, optics.ior, optics.distance, optics.dispersion);
        g.uniform3f(loc('u_reflection'), optics.fresnel, optics.glare, optics.glareHardness);
        g.uniform1f(loc('u_shadow'), s.shadow);
        if (s.breakup) g.uniform2fv(loc('u_offsets[0]'), s.offsets);
        g.uniform2f(loc('u_size'), src.width, src.height);
        g.uniform1f(loc('u_dpr'), r);
        g.uniform1f(loc('u_merge'), s.merge);
        g.uniform1i(loc('u_count'), s.count);
        g.uniform4fv(loc('u_circles[0]'), s.circles);
        g.drawArrays(g.TRIANGLES, 0, 3);
        if (g.getError()) throw Error('WebGL1 render error');
      },
      dispose() {
        g.deleteTexture(t);
        g.deleteTexture(ink);
        g.deleteBuffer(b);
        g.deleteProgram(pr);
        g.deleteShader(vs);
        g.deleteShader(fs);
      },
    };
  }
  const layer = document.createElement('div');
  layer.style.cssText =
    'position:absolute;inset:0;pointer-events:none;overflow:hidden';
  canvas.after(layer);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Canvas 2D unavailable');
  let drawLens: ReturnType<typeof createCanvasLens> | undefined;
  const blur = `blur(${10 * glass.roughness}px)`;
  const nodes = Array.from({ length: 16 }, () => {
    const n = document.createElement('div');
    n.style.cssText =
      'position:absolute;box-shadow:inset 0 1px 4px #fff,inset 0 -2px 5px #9ea6b0,0 2px 8px #13141622';
    layer.append(n);
    return n;
  });
  return {
    limit: 8192,
    render(w, h, r, s, src, rev) {
      if (canvas.width !== src.width || canvas.height !== src.height) {
        canvas.width = src.width;
        canvas.height = src.height;
      }
      ctx.setTransform(src.width / w, 0, 0, src.height / h, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (s.mode === 'lens') {
        layer.style.opacity = '0';
        drawLens ??= createCanvasLens();
        drawLens(ctx, src, s, w, h, rev);
        return;
      }
      drawLens = undefined;
      if (s.breakup) {
        drawSheet(ctx, src, s, w, h);
        s.blobs.forEach((drop, i) => drawDrop(ctx, src, s, w, h, drop, i));
      } else ctx.drawImage(src, 0, 0, w, h);
      const optics = opticsFor(w, h, s);
      layer.style.opacity = String(s.glass * Math.min(1, optics.glare + optics.fresnel));
      nodes.forEach((n, i) => {
        const b = s.blobs[i]?.r ? s.blobs[i] : null;
        n.style.display = b ? 'block' : 'none';
        if (s.frame && i === 0) {
          const { width, height, corner } = s.frame;
          Object.assign(n.style, {
            left: (w - width) / 2 + 'px',
            top: (h - height) / 2 + 'px',
            width: width + 'px',
            height: height + 'px',
            borderRadius: corner + 'px',
            maskImage: 'none',
            backdropFilter: 'none',
            webkitBackdropFilter: 'none',
          });
        } else if (b)
          Object.assign(n.style, {
            borderRadius: '50%',
            maskImage:
              `radial-gradient(closest-side,transparent max(0px,100% - ${0.6 * optics.thickness}px),black 100%)`,
            backdropFilter: blur,
            webkitBackdropFilter: blur,
            left: `${b.x - b.r}px`,
            top: `${b.y - b.r}px`,
            width: `${b.r * 2}px`,
            height: `${b.r * 2}px`,
          });
      });
    },
    dispose() {
      layer.remove();
    },
  };
}
