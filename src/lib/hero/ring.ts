import { ringPath } from "#lib/assets/liquid-ring.ts";
import * as T from "three";

export function createRing(invalidate: () => void, surfaceImage: Promise<HTMLImageElement>) {
  const fragmentShader = /* glsl */ `
    uniform sampler2D landscape;
    uniform sampler2D silhouette;
    uniform sampler2D surface;
    uniform float night;
    uniform vec2 tilt;
    varying vec2 vUv;

    void main() {
      float mask = texture2D(silhouette, vUv).a;
      if (mask < 0.001) discard;

      vec2 p = vUv - 0.5;
      float angle = atan(p.y, p.x);
      vec2 radial = normalize(p);
      vec2 tangent = vec2(-radial.y, radial.x);

      float band = clamp(
        (length(p) - 0.301) /
        (0.136 + 0.016 * cos(4.0 * angle)),
        -1.0,
        1.0
      );

      float twist = sin(4.0 * angle + 2.4 * band);

      // 링 양쪽에서 서로 다른 풍경을 읽도록 띠의 폭보다 크게 굴절시킨다.
      vec2 bend = radial * (0.24 * band + 0.042 * twist)
                + tangent * (0.065 * cos(4.0 * angle + 2.4 * band))
                + tilt * (0.028 * (1.0 - band * band));

      vec2 lens = vUv - bend;
      vec2 dispersion = 0.035 * bend;

      vec3 transmission = vec3(
        texture2D(landscape, lens - dispersion).r,
        texture2D(landscape, lens).g,
        texture2D(landscape, lens + dispersion).b
      );

      vec4 light = texture2D(surface, vUv);

      float luminance = dot(
        light.rgb,
        vec3(0.2126, 0.7152, 0.0722)
      );

      float highlight = smoothstep(0.87, 0.99, luminance);
      float rim = 1.0 - smoothstep(0.56, 0.81, luminance);

      // 눈과 밤하늘처럼 채도가 낮은 곳에서도 대비를 유지한다.
      float edge = smoothstep(0.62, 1.0, abs(band));
      float reflection = mix(0.36, 0.68, edge);
      reflection = mix(reflection, 0.90, max(highlight, rim));

      // 유리 몸체에만 푸른색을 더하고 반사광은 보존한다.
      vec3 moonlit = light.rgb * mix(vec3(0.42, 0.54, 0.72), vec3(0.90, 0.96, 1.0), highlight);
      vec3 glass = mix(
        transmission,
        mix(light.rgb, moonlit, night),
        reflection * light.a
      );

      gl_FragColor = vec4(glass, mask);
    }
  `;

  const vertexShader = /* glsl */ `
    uniform vec2 scale;
    uniform vec2 center;
    varying vec2 vUv;

    void main() {
      vUv = uv;

      gl_Position = vec4(
        position.xy * scale + center,
        0.0,
        1.0
      );
    }
  `;

  const silhouette = document.createElement("canvas");
  silhouette.width = silhouette.height = 1024;
  const context = silhouette.getContext("2d");
  if (!context) {
    throw new Error("Unable to rasterize the liquid ring");
  }
  context.fill(new Path2D(ringPath), "evenodd");

  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  const offset = new T.Vector2();
  const size = new T.Vector2();
  const center = new T.Vector2();

  const material = new T.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,

    uniforms: {
      night: { value: 0 },
      landscape: { value: null },
      silhouette: { value: new T.CanvasTexture(silhouette) },
      surface: { value: null },
      tilt: { value: new T.Vector2() },
      scale: { value: new T.Vector2() },
      center: { value: center },
    },

    vertexShader,
    fragmentShader,
  });

  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);

  const uniforms = material.uniforms;
  let frame: T.FramebufferTexture | undefined;
  let failed = false;
  let disposed = false;

  surfaceImage
    .then((image) => {
      if (disposed) return;
      const surface = new T.Texture(image);
      surface.needsUpdate = true;
      uniforms.surface.value = surface;
    })
    .catch((error) => {
      failed = true;
      if (!disposed) {
        console.warn("Liquid ring texture unavailable", error);
      }
    })
    .finally(() => {
      if (!disposed) invalidate();
    });

  function dispose() {
    disposed = true;
    frame?.dispose();
    uniforms.silhouette.value?.dispose();
    uniforms.surface.value?.dispose();
    quad.geometry.dispose();
    material.dispose();
  }

  function render(
    host: Element,
    viewport: HTMLCanvasElement,
    renderer: T.WebGLRenderer,
    pointer: T.Vector2,
    night: number,
  ) {
    uniforms.night.value = night;
    if (!uniforms.surface.value) return failed;

    // CSS 좌표를 왼쪽 아래가 원점인 프레임버퍼 좌표로 변환한다.
    const { x: width, y: height } = renderer.getDrawingBufferSize(size);
    const canvas = viewport.getBoundingClientRect();
    if (!canvas.width || !canvas.height) return false;

    const rect = host.getBoundingClientRect();
    const ratioX = width / canvas.width;
    const ratioY = height / canvas.height;
    const side = Math.floor(Math.min(rect.width * ratioX, rect.height * ratioY));
    if (!side) return true;

    const x = Math.round((rect.left + rect.width / 2 - canvas.left) * ratioX - side / 2);
    const y = Math.round((canvas.bottom - rect.top - rect.height / 2) * ratioY - side / 2);
    if (x < 0 || y < 0 || x + side > width || y + side > height) return true;

    if (!frame || frame.image.width !== side) {
      frame?.dispose();
      frame = new T.FramebufferTexture(side, side);
      frame.minFilter = frame.magFilter = T.LinearFilter;
      uniforms.landscape.value = frame;
    }

    offset.set(x, y);
    center.set(((x + side / 2) / width) * 2 - 1, ((y + side / 2) / height) * 2 - 1);
    uniforms.scale.value.set(side / width, side / height);
    uniforms.tilt.value.set(pointer.x, -pointer.y);

    // 링 뒤의 배경만 복사하고 이미 그린 풍경 위에 합성한다.
    renderer.copyFramebufferToTexture(frame, offset);
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.autoClear = autoClear;
    }

    return true;
  }
  return { render, dispose };
}
