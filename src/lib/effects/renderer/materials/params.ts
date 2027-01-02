import type { RenderSize } from "../viewport.ts";
import { readColor } from "./theme.ts";

export const controlSelector = ".liquid-header,[data-liquid-gl],.liquid-navigation";

// One vec4 per row in both shaders. Only WebGPU fills the drawing-buffer dimensions.
export const surfaceRows = {
  viewport: 0, // CSS width, CSS height, landscape flag, controls flag
  background: 1, // RGB, drawing-buffer width
  border: 2, // RGB, drawing-buffer height
  muted: 3, // RGB, glyph scroll offset
  tint: 4, // RGB, glass opacity
  firstRectangle: 5, // center x/y, half width/height
};
export const rectangleEnd = surfaceRows.firstRectangle + 3;
export const galleryStart = rectangleEnd;
export const galleryCapacity = 7;
export const surfaceRowCount = galleryStart + galleryCapacity * 2;
export const surfaceByteLength = surfaceRowCount * 4 * Float32Array.BYTES_PER_ELEMENT;
export const surfaceOffset = {
  landscape: surfaceRows.viewport * 4 + 2,
  bufferWidth: surfaceRows.background * 4 + 3,
  bufferHeight: surfaceRows.border * 4 + 3,
  scroll: surfaceRows.muted * 4 + 3,
};

type SurfacePass = "grid" | "landscape" | "controls";

// 고정 렌즈는 전환 결과 위에 합성하므로 페이지 내부 렌즈와 매개변수를 분리한다.
export function surfaceParams(
  root: Element,
  size: RenderSize,
  pass: SurfacePass,
  night = Number(document.documentElement.dataset.theme === "dark"),
  scrollDelta = 0,
) {
  const { width, height, extra } = size;
  const css = getComputedStyle(document.documentElement);
  const color = (key: string) => readColor(css, key).map((channel) => channel / 255);
  const data = new Float32Array(surfaceRowCount * 4);
  data[0] = width;
  data[1] = height;
  data[surfaceOffset.landscape] = +(pass === "landscape");
  data[3] = +(pass === "controls");
  data.set(color("--background"), surfaceRows.background * 4);
  data.set(color("--border"), surfaceRows.border * 4);
  data.set(color("--muted"), surfaceRows.muted * 4);
  data[surfaceOffset.scroll] = (2 * scrollDelta) / height;

  const tint = (248 - 200 * night) / 255;
  data.set([tint, tint, tint, 0.2 + 0.08 * night], surfaceRows.tint * 4);

  const selector = pass === "controls" ? controlSelector : ".liquid-button";
  let offset = surfaceRows.firstRectangle * 4;
  for (const element of root.querySelectorAll(selector)) {
    if (offset >= rectangleEnd * 4) break;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const halfWidth = rect.width / 2;
    const halfHeight = rect.height / 2;
    data[offset] = rect.left + halfWidth;
    data[offset + 1] = rect.top + extra + halfHeight;
    data[offset + 2] = halfWidth;
    data[offset + 3] = halfHeight;
    offset += 4;
  }
  if (pass === "grid") {
    const cards = Array.from(root.querySelectorAll<HTMLElement>("[data-gallery-glass]"))
      .filter((card) => getComputedStyle(card).visibility !== "hidden")
      .sort((a, b) => Number(a.dataset.galleryDepth) - Number(b.dataset.galleryDepth));
    let index = galleryStart * 4;
    for (const card of cards.slice(0, galleryCapacity)) {
      const corners = card.querySelectorAll("[data-gallery-corner]");
      if (corners.length !== 4) continue;
      for (const corner of corners) {
        const rect = corner.getBoundingClientRect();
        data[index++] = rect.x;
        data[index++] = rect.y + extra;
      }
    }
  }
  return data;
}
