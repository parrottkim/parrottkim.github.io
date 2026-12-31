import { ringPath } from "#lib/assets/liquid-ring.ts";
import * as T from "three";

const focalLength = 3.5;
const duration = 2200;
const crest = 1660;
const halfDepth = 0.25;

function ringGeometry() {
  // The mark has two closed contours of absolute cubic segments, outer first.
  const turn = 2 * Math.PI;
  const [outer, inner] = ringPath
    .split("M")
    .slice(1)
    .map((contour) => {
      const path = new T.Path();
      const [x, y, ...points] = contour
        .trim()
        .split(/[ CZ]+/)
        .filter(Boolean)
        .map((n, j) => (Number(n) / 512 - 1) * (j % 2 ? -1 : 1));
      path.moveTo(x, y);
      for (let k = 0; k < points.length; k += 6) {
        path.bezierCurveTo(
          points[k],
          points[k + 1],
          points[k + 2],
          points[k + 3],
          points[k + 4],
          points[k + 5],
        );
      }
      // Both contours are star-shaped. Look up the radius at any polar angle.
      const samples = path
        .getPoints(16)
        .slice(0, -1)
        .map((point) => ({ angle: point.angle(), radius: point.length() }))
        .sort((a, b) => a.angle - b.angle);
      const first = samples[0];
      const last = samples[samples.length - 1];
      samples.unshift({ angle: last.angle - turn, radius: last.radius });
      samples.push({ angle: first.angle + turn, radius: first.radius });

      return (angle: number) => {
        angle %= turn;
        let k = 0,
          end = samples.length - 1;
        while (end - k > 1) {
          const mid = (k + end) >> 1;
          if (samples[mid].angle < angle) k = mid;
          else end = mid;
        }
        const a = samples[k],
          b = samples[k + 1];
        return T.MathUtils.mapLinear(angle, a.angle, b.angle, a.radius, b.radius);
      };
    });

  // Trace the marked edge across the band in 10% steps. Continue just
  // past the inner diagonal so the tip tucks into the following piece.
  const angles = new Float64Array([45, 50.7, 56.1, 62.5, 70.9, 80.3, 89, 98.6, 110, 123, 138]);
  const seam = new T.CubicInterpolant(
    angles.map((_, i) => i / (angles.length - 1)),
    angles,
    1,
  );
  const quarter = Math.PI / 2;
  const sides = 96;
  const steps = 64;
  const layers = 12;
  const positions: number[] = [];
  const coordinates: number[] = [];
  const indices: number[] = [];

  // Front and back share one curve. Only the contact surface between them
  // is recessed, so it doesn't twist the outside of the tube.
  const profile = Array.from({ length: sides }, (_, j) => {
    const section = (turn * j) / sides;
    const band = Math.cos(section);
    const inward = (1 - band) / 2;
    const cut = T.MathUtils.degToRad(seam.evaluate(inward)[0]);
    return { band, inward, cut, z: Math.sin(section) };
  });

  function point(arm: number, along: number, j: number, depth: number) {
    const { band, inward, cut, z } = profile[j];
    const inset = (1 - depth * depth) * (1 - band * band);
    const angle = quarter * (arm + along) + cut;
    const x = Math.cos(angle),
      y = Math.sin(angle);
    const radius = T.MathUtils.lerp(outer(angle), inner(angle), inward + 0.035 * inset);
    positions.push(x * radius, y * radius, halfDepth * z * depth);
    coordinates.push(along, band);
    return positions.length / 3 - 1;
  }

  for (let arm = 0; arm < 4; arm++) {
    const start = positions.length / 3;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j < sides; j++) {
        const a = point(arm, i / steps, j, 1);
        if (i === steps) continue;
        const b = start + i * sides + ((j + 1) % sides);
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }

    // Reuse the skin's boundary vertices and wind each mating face oppositely.
    for (const end of [0, 1]) {
      const row = start + end * steps * sides;
      const half = sides / 2;
      let previous = Array.from({ length: half + 1 }, (_, j) => row + j);
      for (let layer = 1; layer <= layers; layer++) {
        const depth = 1 - (2 * layer) / layers;
        const current = [row];
        for (let j = 1; j < half; j++) {
          current.push(layer === layers ? row + sides - j : point(arm, end, j, depth));
        }
        current.push(row + half);
        for (let j = 0; j < half; j++) {
          const a = previous[j],
            b = previous[j + 1],
            c = current[j + 1],
            d = current[j];
          if (b !== c) indices.push(a, end ? c : b, end ? b : c);
          if (a !== d) indices.push(a, end ? d : c, end ? c : d);
        }
        previous = current;
      }
    }
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(coordinates, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Use the actual cut normals inside. On the skin keep the continuous
  // round profile, independent of which piece owns a boundary vertex.
  const { position, normal, uv } = geometry.attributes;
  const pieceSize = position.count / 4;
  for (let start = 0; start < position.count; start += pieceSize) {
    for (let i = start; i < start + (steps + 1) * sides; i++) {
      const x = position.getX(i),
        y = position.getY(i);
      const scale = uv.getY(i) / Math.hypot(x, y);
      normal.setXYZ(i, x * scale, y * scale, position.getZ(i) / halfDepth);
    }
  }
  return geometry;
}

export function ringPose(elapsed: number, start: number) {
  const grow = T.MathUtils.smoothstep(elapsed, 0, crest);
  // Start the turn after the logo handoff, while the ring is growing.
  const turn = T.MathUtils.smoothstep(elapsed, 380, duration);
  return {
    grow,
    zoom:
      T.MathUtils.lerp(start, 1.03, grow) -
      0.03 * T.MathUtils.smootherstep(elapsed, crest, duration),
    glass: T.MathUtils.smootherstep(elapsed, 0, 880),
    yaw: 2 * Math.PI * turn,
  };
}

export function createRing(invalidate: () => void, surfaceImage: Promise<HTMLImageElement>) {
  const fragmentShader = /* glsl */ `
    uniform sampler2D landscape;
    uniform float zoom;
    uniform vec2 captureOrigin;
    uniform float captureSize;
    varying vec3 viewNormal;
    varying vec3 viewPoint;
    varying vec3 profile;
    varying vec3 tubeTangent;
    uniform sampler2D surface;
    uniform float night;
    uniform vec2 tilt;
    uniform vec3 ink;
    uniform float glassAmount;
    varying vec2 vUv;

    void main() {
      vec3 n = normalize(viewNormal);
      vec3 eye = normalize(-viewPoint);
      vec3 tangent = normalize(tubeTangent);
      float band = profile.y;
      // The cut has a constant longitudinal UV. It reflects the surroundings
      // instead of stretching the front artwork across the contact surface.
      bool contact = abs(profile.z) > 0.99999;
      float along = contact ? 0.0 : profile.z;
      // The spiral changes the optical path, never the mesh or its normals.
      vec3 opticalNormal = normalize(n + tangent * (0.30 * along));
      // Refraction follows each spiral's cross-section in view space.
      vec3 ray = refract(-eye, opticalNormal, 1.0 / 1.46);
      vec2 deflection = zoom * (0.42 * (-eye.xy - ray.xy)
                      + 0.028 * tilt * (1.0 - band * band));
      vec2 lens = (gl_FragCoord.xy - captureOrigin) / captureSize - deflection;
      vec2 dispersion = 0.035 * deflection;

      vec3 transmission = vec3(
        texture2D(landscape, lens - dispersion).r,
        texture2D(landscape, lens).g,
        texture2D(landscape, lens + dispersion).b
      );
      // 밤에도 유리 너머로 굴절된 설산의 명암을 남긴다.
      transmission += 0.72 * night * transmission * (1.0 - transmission);

      vec4 light = texture2D(surface, vUv);

      float luminance = dot(
        light.rgb,
        vec3(0.2126, 0.7152, 0.0722)
      );

      float highlight = smoothstep(mix(0.87, 0.81, night), mix(0.99, 0.96, night), luminance);
      float rim = 1.0 - smoothstep(0.56, 0.81, luminance);

      // 눈과 밤하늘처럼 채도가 낮은 곳에서도 대비를 유지한다.
      float edge = smoothstep(0.62, 1.0, abs(band));
      float reflection = mix(0.56, 0.72, edge);
      reflection = mix(reflection, mix(1.0, 0.96, night), max(highlight, rim));

      // 달빛의 색은 명도에만 적용해 원본의 무지갯빛 반사선을 보존한다.
      vec3 chroma = light.rgb - luminance;
      float prism = smoothstep(0.05, 0.15, length(chroma));
      float polish = max(smoothstep(0.75, 0.94, luminance), 0.80 * prism);
      vec3 moonlit = luminance * mix(vec3(0.42, 0.49, 0.61), vec3(0.96, 0.98, 1.0), polish);
      moonlit = clamp(moonlit + 1.15 * chroma, 0.0, 1.0);
      vec3 glass = mix(
        transmission,
        mix(light.rgb, moonlit, night),
        reflection * light.a
      );

      float facing = clamp(dot(n, eye), 0.0, 1.0);
      float fresnel = pow(1.0 - facing, 3.0);
      float wall = 1.0 - smoothstep(0.0, 0.85, abs(profile.x));
      float cavity = 1.0 - smoothstep(-1.0, -0.3, profile.y);
      // The front image has no side detail. Use reflections on the exposed walls.
      float side = wall * smoothstep(0.05, 0.72, facing);
      vec3 silver = mix(vec3(0.79, 0.83, 0.88), vec3(0.28, 0.35, 0.46), night);
      glass = contact ? mix(transmission, silver, 0.74) : mix(glass, mix(transmission, silver, 0.65), side);
      glass *= 1.0 - 0.26 * cavity * facing;

      // Fixed studio lights sweep across the curved surface as the mesh turns.
      vec3 reflected = reflect(-eye, opticalNormal);
      vec3 stripAxis = contact ? normalize(vec3(0.66, 0.22, -0.3)) : normalize(cross(tangent, opticalNormal));
      float strip = dot(reflected, stripAxis) + 0.16 * along;
      vec3 spread = vec3(strip + 0.48) + side * vec3(-0.055, 0.0, 0.055);
      vec3 shade = exp(-42.0 * spread * spread);
      glass *= 1.0 - (0.06 + 0.42 * side) * shade;
      float softbox = exp(-95.0 * (strip - 0.32) * (strip - 0.32));
      float sheen = pow(max(dot(reflected, normalize(vec3(-0.48, 0.82, -0.3))), 0.0), 6.0);
      // 원본의 밝은 부분이 하얗게 뭉개지지 않도록 남은 밝기 안에서만 빛을 더한다.
      float gloss = 0.46 * fresnel + 0.52 * sheen;
      gloss = mix(gloss, 1.0, softbox * (0.10 + 0.65 * side));
      // 오른쪽 위 달을 향한 곡면에 좁은 반사광과 부드러운 번짐을 겹친다.
      float moon = max(dot(reflected, normalize(vec3(0.26, 0.42, -0.87))), 0.0);
      gloss = mix(gloss, 1.0, night * (0.22 * pow(moon, 16.0) + 0.68 * pow(moon, 180.0)));
      glass = mix(glass, vec3(1.0), gloss * mix(0.65, 1.0, night));
      gl_FragColor = vec4(mix(ink, glass, glassAmount), 1.0);
    }
  `;

  const vertexShader = /* glsl */ `
    uniform vec2 scale;
    uniform vec2 center;
    varying vec2 vUv;
    varying vec3 viewNormal;
    varying vec3 viewPoint;
    varying vec3 profile;
    varying vec3 tubeTangent;

    void main() {
      vec2 radial = normalize(position.xy);
      vec2 tangent = vec2(-radial.y, radial.x);
      tubeTangent = normalMatrix * vec3(tangent, 0.0);
      profile = vec3(normal.z, uv.y, 2.0 * uv.x - 1.0);

      vUv = position.xy * 0.5 + 0.5;
      viewNormal = normalMatrix * normal;
      viewPoint = (modelViewMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * vec4(viewPoint, 1.0);
      gl_Position.xy = gl_Position.xy * scale + center * gl_Position.w;
    }
  `;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(
    T.MathUtils.radToDeg(2 * Math.atan(1 / focalLength)),
    1,
    0.1,
    1000,
  );
  const perspective = camera.projectionMatrix;
  const inversePerspective = camera.projectionMatrixInverse;
  const blended = perspective.clone();
  const inverseBlended = new T.Matrix4();
  const offset = new T.Vector2();
  const size = new T.Vector2();
  const center = new T.Vector2();

  const ink = new T.Color();
  const material = new T.ShaderMaterial({
    toneMapped: false,

    uniforms: {
      ink: { value: ink },
      glassAmount: { value: 1 },
      night: { value: 0 },
      landscape: { value: null },
      captureOrigin: { value: offset },
      captureSize: { value: 1 },
      surface: { value: null },
      tilt: { value: new T.Vector2() },
      zoom: { value: 1 },
      scale: { value: new T.Vector2() },
      center: { value: center },
    },

    vertexShader,
    fragmentShader,
  });

  const geometry = ringGeometry();
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const background = new T.Color();
  const backdrop = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      // Keep blending in the opaque queue, before the ring.
      blending: T.CustomBlending,
      blendSrc: T.SrcAlphaFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.OneFactor,
      uniforms: { tint: { value: background }, opacity: { value: 1 } },
      vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform vec3 tint;
      uniform float opacity;
      void main() { gl_FragColor = vec4(tint, opacity); }`,
    }),
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  scene.add(backdrop);

  const uniforms = material.uniforms;
  let frame: T.FramebufferTexture | undefined;
  let introProgress: number | undefined;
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
    uniforms.surface.value?.dispose();
    backdrop.geometry.dispose();
    backdrop.material.dispose();
    mesh.geometry.dispose();
    material.dispose();
  }

  function restorePerspective() {
    if (camera.projectionMatrix === blended) {
      camera.projectionMatrix = perspective;
      camera.projectionMatrixInverse = inversePerspective;
    }
  }

  function render(
    host: Element,
    viewport: HTMLCanvasElement,
    renderer: T.WebGLRenderer,
    pointer: T.Vector2,
    night: number,
    logoRect: DOMRectReadOnly | undefined,
    elapsed: number,
  ) {
    backdrop.visible = false;
    introProgress = undefined;
    uniforms.night.value = night;
    if (!uniforms.surface.value) return failed;

    // CSS 좌표를 왼쪽 아래가 원점인 프레임버퍼 좌표로 변환한다.
    const { x: width, y: height } = renderer.getDrawingBufferSize(size);
    const canvas = viewport.getBoundingClientRect();
    if (!canvas.width || !canvas.height) {
      restorePerspective();
      return false;
    }

    const rect = host.getBoundingClientRect();
    const ratioX = width / canvas.width;
    const ratioY = height / canvas.height;
    const side = Math.floor(Math.min(rect.width * ratioX, rect.height * ratioY));

    const x = Math.round((rect.left + rect.width / 2 - canvas.left) * ratioX - side / 2);
    const y = Math.round((canvas.bottom - rect.top - rect.height / 2) * ratioY - side / 2);
    if (!side || x < 0 || y < 0 || x + side > width || y + side > height) {
      restorePerspective();
      return true;
    }

    if (!frame || frame.image.width !== side) {
      frame?.dispose();
      frame = new T.FramebufferTexture(side, side);
      frame.minFilter = frame.magFilter = T.LinearFilter;
      uniforms.landscape.value = frame;
    }

    const logo =
      elapsed < duration && logoRect && logoRect.width > 0 && logoRect.height > 0
        ? logoRect
        : undefined;
    const pose = logo ? ringPose(elapsed, (logo.width * ratioX) / side) : null;
    const zoom = pose?.zoom ?? 1;
    const handoff = 1 - (pose?.grow ?? 1);
    const yaw = pose?.yaw ?? 0;
    // Match the reference head-on. Restore perspective smoothly during the flip.
    const flat = 1 - T.MathUtils.smoothstep(Math.abs(Math.sin(yaw)), 0, 0.8);
    const distance = focalLength / zoom;
    camera.position.z = halfDepth + distance;
    if (flat) {
      // Anchor the logo at the front face and the full-size ring at its midplane.
      camera.projectionMatrix = blended;
      camera.projectionMatrixInverse = inverseBlended;
      const m = blended.elements;
      const depthScale = distance / (camera.far - camera.near);
      m[10] = T.MathUtils.lerp(perspective.elements[10], -2 * depthScale, flat);
      m[14] = T.MathUtils.lerp(
        perspective.elements[14],
        -(camera.far + camera.near) * depthScale,
        flat,
      );
      m[11] = flat - 1;
      m[15] = flat * (camera.position.z - halfDepth * handoff);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    } else restorePerspective();
    backdrop.visible = !!logo && elapsed < 310;
    backdrop.material.uniforms.opacity.value = backdrop.visible
      ? 1 - T.MathUtils.smoothstep(elapsed, 0, 310)
      : 0;
    mesh.rotation.y = yaw;
    uniforms.glassAmount.value = pose?.glass ?? 1;
    uniforms.zoom.value = zoom;

    offset.set(x, y);
    uniforms.captureSize.value = side;
    center.set(((x + side / 2) / width) * 2 - 1, ((y + side / 2) / height) * 2 - 1);
    uniforms.scale.value.set(side / width, side / height);
    if (logo && handoff) {
      const cx = (logo.left + logo.width / 2 - canvas.left) * ratioX;
      const cy = (canvas.bottom - logo.top - logo.height / 2) * ratioY;
      center.x = T.MathUtils.lerp(center.x, (2 * cx) / width - 1, handoff);
      center.y = T.MathUtils.lerp(center.y, (2 * cy) / height - 1, handoff);
      uniforms.scale.value.y +=
        (handoff * (logo.height * ratioY - logo.width * ratioX)) / (zoom * height);
    }
    uniforms.tilt.value.set(pointer.x, -pointer.y);

    // 링 뒤의 배경만 복사하고 이미 그린 풍경 위에 합성한다.
    renderer.copyFramebufferToTexture(frame, offset);
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.clearDepth();
      renderer.render(scene, camera);
      if (backdrop.visible) introProgress = 1 - backdrop.material.uniforms.opacity.value;
    } finally {
      renderer.autoClear = autoClear;
    }

    return true;
  }
  return {
    render,
    dispose,
    ink,
    background,
    get introProgress(): number | undefined {
      return disposed ? undefined : introProgress;
    },
    get ready() {
      return !disposed && !!uniforms.surface.value;
    },
  };
}
