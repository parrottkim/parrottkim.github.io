import { ringPath } from "#lib/assets/liquid-ring.ts";
import * as T from "three";

const focalLength = 3.5;
const duration = 2200;
const crest = 1660;
// Camera framing is independent of the local section radius.
const focusOffset = 0.25;
// Fraction of a quarter turn that each tip reaches inside its neighbor.
const overlap = 0.2;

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
  const sections: number[] = [];
  const indices: number[] = [];

  // Shared section angles keep the front and back symmetric.
  const profile = Array.from({ length: sides }, (_, j) => {
    const section = (turn * j) / sides;
    const band = Math.cos(section);
    const inward = (1 - band) / 2;
    const cut = T.MathUtils.degToRad(seam.evaluate(inward)[0]);
    const lo = Math.max(0, inward - 0.01);
    const hi = Math.min(1, inward + 0.01);
    const slope = T.MathUtils.degToRad(seam.evaluate(hi)[0] - seam.evaluate(lo)[0]) / (hi - lo);
    return { band, inward, cut, slope, z: Math.sin(section) };
  });

  function point(arm: number, along: number, j: number, depth: number) {
    const { band, inward, cut, slope, z } = profile[j];
    // Bury the overlap inside the glass. The outside follows the
    // same circular section right through the two ends of each piece.
    const inset = (1 - depth * depth) * z * z;
    const angle = quarter * (arm + along + overlap * inset) + cut;
    const outside = outer(angle),
      inside = inner(angle);
    const radius = T.MathUtils.lerp(outside, inside, inward + 0.035 * inset);
    const sectionRadius = (outside - inside) / 2;
    positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, sectionRadius * z * depth);
    coordinates.push(along, band);
    sections.push(sectionRadius, radius, (slope * radius) / (2 * sectionRadius), 1 - depth * depth);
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
  geometry.setAttribute("sectionData", new T.Float32BufferAttribute(sections, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Sample both sides of a joint for the outer normal. Keep the actual
  // normals of the curved internal faces for an isolated piece.
  const { position, normal } = geometry.attributes;
  const pieceSize = position.count / 4;
  const along = new T.Vector3(),
    around = new T.Vector3(),
    tmp = new T.Vector3();
  for (let start = 0; start < position.count; start += pieceSize) {
    const previous = (start + position.count - pieceSize) % position.count;
    const next = (start + pieceSize) % position.count;
    for (let row = 0; row <= steps; row++) {
      const base = start + row * sides;
      const before = row ? base - sides : previous + (steps - 1) * sides;
      const after = row < steps ? base + sides : next + sides;
      for (let j = 0; j < sides; j++) {
        along
          .fromBufferAttribute(position, after + j)
          .sub(tmp.fromBufferAttribute(position, before + j));
        around
          .fromBufferAttribute(position, base + ((j + 1) % sides))
          .sub(tmp.fromBufferAttribute(position, base + ((j + sides - 1) % sides)));
        along.cross(around).normalize();
        normal.setXYZ(base + j, along.x, along.y, along.z);
      }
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
    varying vec4 profile;
    varying vec3 tubeTangent;
    varying vec4 sectionInfo;
    varying vec3 radialDirection;
    uniform sampler2D surface;
    uniform float night;
    uniform vec2 tilt;
    uniform vec3 ink;
    uniform float glassAmount;
    varying vec3 frontNormal;

    struct GlassRay {
      vec2 offset;
      float sky;
      vec3 bounce;
    };

    // Approximate the glass locally by a cylinder. The ray's midpoint
    // moves across a curved internal interface as the ring turns.
    GlassRay throughGlass(vec3 eye, vec3 n, vec3 axis, vec3 seam, float ior) {
      vec3 inside = refract(-eye, n, 1.0 / ior);
      float depth = max(0.0, 1.0 - profile.y * profile.y);
      float reach = ${overlap} * depth;
      float drift = dot(inside, seam) * sectionInfo.x / (1.5707963 * sectionInfo.y);
      // Measure distance to the closest of the four joints, wrapping
      // across the shared UV boundary. The buried tip spans [0, reach].
      float phase = fract(profile.z + drift - 0.5 * reach + 0.5) - 0.5;
      float u = phase / (0.055 + 0.65 * reach);
      float bend = reach * (0.52 - 2.7 * u) * exp(-1.65 * u * u);
      inside = normalize(inside + normalize(seam) * bend * (ior - 1.0) * 2.0);
      vec3 across = inside - axis * dot(inside, axis);
      float chord = -2.0 * dot(n, inside) / max(dot(across, across), 0.001);
      vec3 exitNormal = normalize(n + chord * across);
      vec3 outside = refract(inside, -exitNormal, ior);
      // Roll into internal reflection near the critical angle.
      float cosine = dot(inside, exitNormal);
      float escape = 1.0 - ior * ior * (1.0 - cosine * cosine);
      vec3 bounce = reflect(inside, exitNormal);
      outside = mix(bounce, outside, smoothstep(0.0, 0.09, escape));
      float sky = dot(outside, normalize(vec3(0.62, 0.78, 0.1)));
      vec2 travel = (inside.xy + eye.xy) * (chord * sectionInfo.x);
      return GlassRay(0.46 * travel + 0.12 * (outside.xy + eye.xy), sky, bounce);
    }

    // Keep the original head-on fallback, but trace the moving reflection
    // in camera space. No object-space texture anchor is used.
    vec2 internalReflectionUV(vec3 bounce) {
      float arc = 2.13 + dot(bounce, vec3(0.52, 1.44, 0.05)) + 0.12 * viewPoint.y;
      float radius = 0.57 + 0.20 * dot(bounce.xy, vec2(0.91, -0.38));
      return 0.5 + 0.5 * radius * vec2(cos(arc), sin(arc));
    }

    void main() {
      vec3 n = normalize(viewNormal);
      vec3 eye = normalize(-viewPoint);
      vec3 tangent = normalize(tubeTangent);
      float band = profile.y;
      float contact = smoothstep(0.0, 0.30, profile.w);
      vec3 radial = normalize(radialDirection);
      vec3 seam = tangent + sectionInfo.z * radial;
      vec3 axis = tangent - n * dot(n, tangent);
      axis *= inversesqrt(max(dot(axis, axis), 0.00001));
      vec2 lens = (gl_FragCoord.xy - captureOrigin) / captureSize
                - 0.028 * zoom * tilt * (1.0 - band * band);
      GlassRay red = throughGlass(eye, n, axis, seam, 1.448);
      GlassRay green = throughGlass(eye, n, axis, seam, 1.460);
      GlassRay blue = throughGlass(eye, n, axis, seam, 1.472);
      vec3 transmission = vec3(
        texture2D(landscape, lens + zoom * red.offset).r,
        texture2D(landscape, lens + zoom * green.offset).g,
        texture2D(landscape, lens + zoom * blue.offset).b
      );
      // 밤에도 유리 너머로 굴절된 설산의 명암을 남긴다.
      transmission += 0.72 * night * transmission * (1.0 - transmission);

      // The sample records the studio as seen head-on. Reproject the tube
      // in camera space, then follow the change in the reflected ray.
      vec3 reflected = reflect(-eye, n);
      vec3 headOn = reflect(-eye, normalize(frontNormal));
      float front = smoothstep(0.0, 1.0, sectionInfo.w * sectionInfo.w);
      float oblique = 1.0 - front;
      float centerRadius = sectionInfo.y - band * sectionInfo.x;
      vec2 direction = radial.xy / max(0.001, length(radial.xy));
      vec2 lookup = viewPoint.xy + centerRadius * (direction - radial.xy);
      float margin = 1.0 - abs(dot(n.xy, direction));
      lookup += 0.44 * margin * sectionInfo.x * (reflected.xy - headOn.xy);
      lookup += 0.24 * (1.0 - front) * green.offset;
      vec2 faceUV = 0.5 + 0.5 * lookup;
      vec4 reference = texture2D(surface, faceUV);
      // Feather just the projected boundary. The glints stay at full resolution.
      float coverage = smoothstep(0.48, 0.98, textureLod(surface, faceUV, 5.0).a);
      float faceWeight = front * reference.a * (1.0 - contact) * coverage;
      float internalWeight = 1.0 - faceWeight;
      // Follow the reflected ray from the same camera-space lookup used
      // by the frontal image. Bound the displacement to the opaque annulus.
      vec2 rayLookup = lookup + 0.32 * sectionInfo.x * (green.bounce.xy - reflected.xy);
      float rayLength = length(rayLookup);
      vec2 legacyUV = internalReflectionUV(green.bounce);
      vec2 rayUV = 0.5 + 0.5 * rayLookup *
        (clamp(rayLength, 0.37, 0.77) / max(rayLength, 0.001));
      // The projected centre has no unique polar direction. Fade to the
      // original ray lookup there rather than normalizing a zero vector.
      float rayWeight = smoothstep(0.06, 0.22, rayLength);
      float transition = smoothstep(0.0, 1.0, oblique);
      vec2 movingUV = mix(legacyUV, rayUV, rayWeight);
      vec3 internalLight = mix(texture2D(surface, legacyUV).rgb,
                               texture2D(surface, movingUV).rgb, transition);
      vec3 light = mix(internalLight, reference.rgb, faceWeight);
      // Preserve the original frontal contrast, without amplifying the
      // difference between the two samples during the turn.
      light = clamp(light + 1.9 * front * faceWeight * internalWeight * (light - 0.82), 0.0, 1.0);

      float luminance = dot(light, vec3(0.2126, 0.7152, 0.0722));
      float highlight = smoothstep(mix(0.87, 0.81, night), mix(0.99, 0.96, night), luminance);
      float rim = 1.0 - smoothstep(0.56, 0.81, luminance);

      float edge = smoothstep(0.62, 1.0, abs(band));
      vec3 chroma = light - luminance;
      float prism = smoothstep(0.05, 0.15, length(chroma));
      // Protect the fine prismatic bands from the bright snow behind the ring.
      float detail = max(max(highlight, rim * (1.0 - 0.65 * oblique)), prism * (1.0 - night));
      float reflection = mix(0.82 + 0.07 * edge, 0.56 + 0.16 * edge, night);
      reflection = mix(reflection, mix(1.0, 0.96, night), detail);
      vec3 daylight = clamp(light + 0.14 * (light - 0.79) + 0.17 * chroma, 0.0, 1.0);
      // 달빛의 색은 명도에만 적용해 원본의 무지갯빛 반사선을 보존한다.
      float polish = max(smoothstep(0.75, 0.94, luminance), 0.80 * prism);
      vec3 moonlit = luminance * mix(vec3(0.42, 0.49, 0.61), vec3(0.96, 0.98, 1.0), polish);
      moonlit = clamp(moonlit + 1.15 * chroma, 0.0, 1.0);
      float facing = clamp(dot(n, eye), 0.0, 1.0);
      float fresnel = pow(1.0 - facing, 3.0);
      float wall = 1.0 - smoothstep(0.0, 0.85, abs(profile.x));
      float cavity = 1.0 - smoothstep(-1.0, -0.3, band);
      float side = wall * smoothstep(0.05, 0.72, facing);

      vec3 silver = mix(vec3(0.79, 0.83, 0.88), vec3(0.38, 0.45, 0.56), night);
      vec3 landscapeLight = texture2D(landscape, 0.5 + 0.48 * reflected.xy).rgb;
      vec3 studio = silver * (0.70 + 0.46 * smoothstep(-0.32, 0.19, reflected.y));
      vec3 environment = mix(studio, landscapeLight, 0.30);
      float environmentWeight = 0.18 * side * (1.0 - detail);
      vec3 surfaceLight = mix(mix(daylight, moonlit, night), environment, environmentWeight);
      // Fill only dark reflections at oblique viewing angles.
      float darkReflection = 1.0 - smoothstep(0.20, 0.65, luminance);
      surfaceLight = mix(surfaceLight, max(surfaceLight, environment),
                         0.40 * oblique * darkReflection);
      vec3 glass = mix(transmission, surfaceLight, reflection);
      glass *= 1.0 - 0.23 * cavity * facing * (1.0 - 0.70 * front * (1.0 - night));

      // The three exit rays cross the same strip of sky at different angles.
      // Keep the dispersion on the moving glass, including the return of the lip.
      vec3 delta = vec3(red.sky, green.sky, blue.sky) - 0.36;
      vec3 flare = exp(-680.0 * delta * delta);
      vec3 shadow = delta + 0.115;
      glass *= 1.0 - 0.27 * (1.0 - 0.55 * oblique) * internalWeight * exp(-95.0 * shadow * shadow);
      glass = mix(glass, vec3(1.0), (0.045 + 0.23 * internalWeight) * flare);
      float strip = dot(reflected, normalize(vec3(0.39, 0.86, -0.33)));
      float softbox = exp(-185.0 * (strip - 0.43) * (strip - 0.43));
      float horizon = reflected.x + 0.26 * reflected.y + 0.48;
      vec3 spectrum = horizon + vec3(-0.038, 0.0, 0.038);
      glass *= 1.0 - 0.22 * (1.0 - 0.55 * oblique) * side * exp(-42.0 * spectrum * spectrum);
      float sheen = pow(max(dot(reflected, normalize(vec3(-0.48, 0.82, -0.3))), 0.0), 6.0);
      // 원본의 밝은 부분이 하얗게 뭉개지지 않도록 남은 밝기 안에서만 빛을 더한다.
      float gloss = 0.46 * fresnel + 0.52 * sheen;
      gloss = mix(gloss, 1.0, softbox * (0.07 + 0.22 * internalWeight));
      // 오른쪽 위 달을 향한 곡면에 좁은 반사광과 부드러운 번짐을 겹친다.
      float moon = max(dot(reflected, normalize(vec3(0.26, 0.42, -0.87))), 0.0);
      gloss = mix(gloss, 1.0, night * (0.22 * pow(moon, 16.0) + 0.68 * pow(moon, 180.0)));
      glass = mix(glass, vec3(1.0), gloss * mix(0.50 - 0.30 * faceWeight, 0.83 + 0.17 * faceWeight, night));
      gl_FragColor = vec4(mix(ink, glass, glassAmount), 1.0);
    }
  `;

  const vertexShader = /* glsl */ `
    attribute vec4 sectionData;
    uniform vec2 scale;
    uniform vec2 center;
    varying vec3 frontNormal;
    varying vec3 viewNormal;
    varying vec3 viewPoint;
    varying vec4 profile;
    varying vec3 tubeTangent;
    varying vec4 sectionInfo;
    varying vec3 radialDirection;

    void main() {
      sectionInfo = vec4(sectionData.xyz, abs(normalMatrix[2].z));
      vec2 radial = normalize(position.xy);
      radialDirection = normalMatrix * vec3(radial, 0.0);
      vec2 tangent = vec2(-radial.y, radial.x);
      tubeTangent = normalMatrix * vec3(tangent, 0.0);
      profile = vec4(normal.z, uv.y, uv.x, sectionData.w);

      viewNormal = normalMatrix * normal;
      // Undo only the tilt, preserving rotation around the viewing axis.
      // Both faces use the nearest head-on orientation.
      vec3 pole = normalMatrix[2] * (normalMatrix[2].z < 0.0 ? -1.0 : 1.0);
      vec3 halfway = normalize(pole + vec3(0.0, 0.0, 1.0));
      frontNormal = reflect(viewNormal, halfway) * vec3(1.0, 1.0, -1.0);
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
    camera.position.z = focusOffset + distance;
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
      m[15] = flat * (camera.position.z - focusOffset * handoff);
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
