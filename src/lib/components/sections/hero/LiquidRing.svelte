<script lang="ts">
  import { onMount } from "svelte";
  import { asset } from "$app/paths";
  import * as T from "three";

  let host: HTMLDivElement;

  // Fragment Shader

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

      // Bend past the band width so the two edges sample distinct scenery.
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

      // Keep neutral snow and dark skies as visible as saturated scenery.
      float edge = smoothstep(0.62, 1.0, abs(band));
      float reflection = mix(0.36, 0.68, edge);
      reflection = mix(reflection, 0.90, max(highlight, rim));

      // Keep the bright specular edges while cooling the body of the glass.
      vec3 moonlit = light.rgb * mix(vec3(0.42, 0.54, 0.72), vec3(0.90, 0.96, 1.0), highlight);
      vec3 glass = mix(
        transmission,
        mix(light.rgb, moonlit, night),
        reflection * light.a
      );

      gl_FragColor = vec4(glass, mask);
    }
  `;

  // Vertex Shader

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

  // Silhouette

  async function loadSilhouette() {
    const image = new Image(1024, 1024);

    image.src = asset("icons/liquid-ring.svg");

    await image.decode();

    const canvas = document.createElement("canvas");

    canvas.width = canvas.height = 1024;

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Unable to rasterize the liquid ring");
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    return new T.CanvasTexture(canvas);
  }

  // Scene

  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();

  const offset = new T.Vector2(),
    size = new T.Vector2(),
    center = new T.Vector2();

  // Material

  const material = new T.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,

    uniforms: {
      night: { value: 0 },
      landscape: { value: null },
      silhouette: { value: null },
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

  // Framebuffer

  let frame: T.FramebufferTexture | undefined;
  let failed = false;

  const uniforms = material.uniforms;

  // Lifecycle

  onMount(() => {
    let disposed = false;

    Promise.allSettled([
      loadSilhouette(),
      new T.TextureLoader().loadAsync(asset("images/image.png")),
    ]).then(([mask, surface]) => {
      if (
        disposed ||
        mask.status === "rejected" ||
        surface.status === "rejected"
      ) {
        failed = true;

        if (mask.status === "fulfilled") {
          mask.value.dispose();
        }

        if (surface.status === "fulfilled") {
          surface.value.dispose();
        }

        if (!disposed) {
          console.warn("Liquid ring textures could not be loaded");
        }

        return;
      }

      uniforms.silhouette.value = mask.value;
      uniforms.surface.value = surface.value;
    });

    return () => {
      disposed = true;

      frame?.dispose();

      uniforms.silhouette.value?.dispose();
      uniforms.surface.value?.dispose();

      quad.geometry.dispose();
      material.dispose();
    };
  });

  // Render

  export function render(renderer: T.WebGLRenderer, pointer: T.Vector2, night: number) {
    uniforms.night.value = night;
    if (!uniforms.surface.value) return failed;
    if (!host) return false;

    const { x: width, y: height } = renderer.getDrawingBufferSize(size);

    const canvas = renderer.domElement.getBoundingClientRect(),
      rect = host.getBoundingClientRect();

    if (!canvas.width || !canvas.height) return false;

    // Convert CSS coordinates to framebuffer coordinates.

    const ratioX = width / canvas.width,
      ratioY = height / canvas.height;

    const side = Math.floor(
      Math.min(rect.width * ratioX, rect.height * ratioY),
    );

    if (!side) return false;

    // Framebuffer origin is at the bottom-left.

    const x = Math.round(
      (rect.left + rect.width / 2 - canvas.left) * ratioX - side / 2,
    );

    const y = Math.round(
      (canvas.bottom - rect.top - rect.height / 2) * ratioY - side / 2,
    );

    if (x < 0 || y < 0 || x + side > width || y + side > height) {
      return false;
    }

    // Resize framebuffer texture.

    if (!frame || frame.image.width !== side) {
      frame?.dispose();

      frame = new T.FramebufferTexture(side, side);

      frame.minFilter = frame.magFilter = T.LinearFilter;

      uniforms.landscape.value = frame;
    }

    // Position

    offset.set(x, y);

    center.set(
      ((x + side / 2) / width) * 2 - 1,
      ((y + side / 2) / height) * 2 - 1,
    );

    uniforms.scale.value.set(side / width, side / height);

    uniforms.tilt.value.set(pointer.x, -pointer.y);

    // Composite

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
</script>

<div class="liquid-ring-host" bind:this={host} aria-hidden="true"></div>

<style>
  .liquid-ring-host {
    width: min(65vw, 42dvh, 1024px);
    aspect-ratio: 1;
    flex-shrink: 0;
    pointer-events: none;
  }
</style>
