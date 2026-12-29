import * as T from "three";

export function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
  });
  renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
    throw Error(
      [
        gl.getProgramInfoLog(program),
        gl.getShaderInfoLog(vertexShader),
        gl.getShaderInfoLog(fragmentShader),
      ].join("\n"),
    );
  };
  return renderer;
}

export function landscapeRenderer(canvas: HTMLCanvasElement) {
  const renderer = createRenderer(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.NeutralToneMapping;
  return renderer;
}

export function resizeDrawingBuffer(renderer: T.WebGLRenderer, width: number, height: number) {
  const gl = renderer.getContext();
  if (Math.max(width, height) > renderer.capabilities.maxTextureSize) {
    throw new RangeError("Viewport exceeds the WebGL texture size limit");
  }
  renderer.setSize(width, height, false);
  if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) {
    throw new RangeError("WebGL could not allocate a native-resolution framebuffer");
  }
}
