import type { RenderSize } from "../viewport.ts";

const dynamicRasters = new WeakMap<HTMLImageElement, { key: string; canvas: HTMLCanvasElement }>();
const maxStaticRasters = 6;
const maxStaticBytes = 144 * 1024 ** 2;

function rasterize(
  image: HTMLImageElement,
  rect: DOMRect,
  dpr: number,
  staticRasters: Map<string, HTMLCanvasElement>,
) {
  const style = getComputedStyle(image);
  const scale = Math.min(dpr, 4096 / Math.max(rect.width, rect.height));
  const canvasWidth = Math.max(1, Math.round(rect.width * scale));
  const canvasHeight = Math.max(1, Math.round(rect.height * scale));
  const radius = parseFloat(style.borderTopLeftRadius) * scale;
  const url = image.currentSrc;
  const isStatic = image.dataset.sceneImage === "static" && url !== "";
  const key = [
    canvasWidth,
    canvasHeight,
    scale,
    radius,
    style.objectFit,
    style.objectPosition,
    url,
  ].join("|");
  if (isStatic) {
    const cached = staticRasters.get(key);
    if (cached) {
      staticRasters.delete(key);
      staticRasters.set(key, cached);
      return cached;
    }
  } else {
    const cached = dynamicRasters.get(image);
    if (cached?.key === key) return cached.canvas;
  }

  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const context = canvas.getContext("2d")!;
  context.roundRect(0, 0, canvasWidth, canvasHeight, radius);
  context.clip();
  const { naturalWidth, naturalHeight } = image;
  const cover = Math.max(canvasWidth / naturalWidth, canvasHeight / naturalHeight);
  const contain = Math.min(canvasWidth / naturalWidth, canvasHeight / naturalHeight);
  let imageScale = 0;
  switch (style.objectFit) {
    case "cover":
      imageScale = cover;
      break;
    case "contain":
      imageScale = contain;
      break;
    case "none":
      imageScale = scale;
      break;
    case "scale-down":
      imageScale = Math.min(scale, contain);
      break;
  }

  const width = imageScale ? naturalWidth * imageScale : canvasWidth;
  const height = imageScale ? naturalHeight * imageScale : canvasHeight;
  const [x, y] = style.objectPosition.split(" ");
  const offset = (value: string, space: number) =>
    value.endsWith("%") ? (space * parseFloat(value)) / 100 : parseFloat(value) * scale;
  context.drawImage(
    image,
    offset(x, canvasWidth - width),
    offset(y, canvasHeight - height),
    width,
    height,
  );
  const brightness = style.filter.match(/brightness\(([\d.]+)(%?)\)/);

  if (brightness) {
    const value = Number(brightness[1]) / (brightness[2] ? 100 : 1);

    if (value < 1) {
      context.save();
      context.globalCompositeOperation = "source-atop";
      context.fillStyle = `rgba(0, 0, 0, ${1 - value})`;
      context.fillRect(0, 0, canvasWidth, canvasHeight);
      context.restore();
    }
  }
  if (isStatic) {
    staticRasters.set(key, canvas);
    let bytes = 0;
    for (const crop of staticRasters.values()) bytes += crop.width * crop.height * 4;
    for (const [oldest, crop] of staticRasters) {
      if (staticRasters.size <= maxStaticRasters && bytes <= maxStaticBytes) break;
      staticRasters.delete(oldest);
      bytes -= crop.width * crop.height * 4;
    }
  } else dynamicRasters.set(image, { key, canvas });
  return canvas;
}

export function layoutImages(
  root: Element,
  size: RenderSize,
  staticRasters: Map<string, HTMLCanvasElement>,
) {
  const { width, height, dpr, extra } = size;
  const images: HTMLCanvasElement[] = [];
  const vertices: number[] = [];
  for (const image of root.querySelectorAll<HTMLImageElement>("img[data-scene-image]")) {
    if (!image.complete || !image.naturalWidth) continue;
    const rect = image.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    images.push(rasterize(image, rect, dpr, staticRasters));
    // 이미지마다 정점 여섯 개를 글자 앞에 둔다. 알파 0은 원본 색상 사용을 뜻한다.
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [0, 1],
      [1, 0],
      [1, 1],
    ]) {
      const x = rect.left + u * rect.width;
      const y = rect.top + extra + v * rect.height;
      vertices.push((2 * x) / width - 1, 1 - (2 * y) / height, u, v, 0, 0, 0, 0);
    }
  }
  return { images, vertices };
}

export function syncImages<T>(
  textures: Map<HTMLCanvasElement, T>,
  images: HTMLCanvasElement[],
  upload: (source: HTMLCanvasElement) => T,
  release: (texture: T) => void,
) {
  for (const [source, texture] of textures) {
    if (!images.includes(source)) {
      release(texture);
      textures.delete(source);
    }
  }
  for (const source of images) {
    if (!textures.has(source)) {
      textures.set(source, upload(source));
    }
  }
}
