import { requestEffectsFrame } from "../core/frame.ts";
export const frame = () =>
  new Promise<void>((resolve) => requestEffectsFrame(() => resolve()));

export function viewportMatches(content: HTMLElement, host: HTMLElement) {
  const r = content.getBoundingClientRect();
  // The native path copies the visible viewport, including fractional layouts.
  if (content.querySelector("[data-transition-frame]")) {
    return (
      host.clientWidth > 0 &&
      host.clientHeight > 0 &&
      r.width > 0 &&
      r.height > 0
    );
  }
  return (
    host.clientWidth > 0 &&
    host.clientHeight > 0 &&
    Math.abs(r.left) < 1 &&
    Math.abs(r.top) < 1 &&
    Math.abs(r.width - host.clientWidth) < 1 &&
    Math.abs(r.height - host.clientHeight) < 1 &&
    content.scrollWidth <= host.clientWidth + 1 &&
    content.scrollHeight <= host.clientHeight + 1
  );
}

// liquidGL draws its outer shadows in CSS, outside the WebGL canvas.
function paintShadow(
  ctx: CanvasRenderingContext2D,
  rect: DOMRect,
  radius: number,
  shadow: string,
) {
  if (!shadow || shadow === "none") return;
  const { left, top, width, height } = rect;
  const { a: scale, d: scaleY } = ctx.getTransform();
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, ctx.canvas.width / scale, ctx.canvas.height / scaleY);
  ctx.roundRect(left, top, width, height, radius);
  ctx.clip("evenodd");
  for (const layer of shadow.split(/,(?![^()]*\))/).reverse()) {
    const color = layer.match(
      /(?:rgba?|hsla?|color|oklch|oklab|lab|lch)\([^)]+\)/,
    )?.[0];
    if (!color || layer.includes("inset")) continue;
    const [x, y, blur = 0, spread = 0] = (
      layer.replace(color, "").match(/-?(?:\d*\.)?\d+(?:px)?(?=\s|$)/g) ?? []
    ).map(parseFloat);
    if (x === undefined || y === undefined) continue;
    if (width + spread * 2 <= 0 || height + spread * 2 <= 0) continue;
    ctx.save();
    if (blur) {
      // Move the caster offscreen so only its shadow reaches the clipped area.
      const offset = ctx.canvas.width + width * scale;
      ctx.translate(-offset / scale, 0);
      ctx.shadowColor = color;
      ctx.shadowOffsetX = offset;
      ctx.shadowBlur = blur * scale;
      ctx.fillStyle = "#000";
    } else ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(
      left + x - spread,
      top + y - spread,
      width + spread * 2,
      height + spread * 2,
      Math.max(0, radius + spread),
    );
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// The opted-in sections consist of a backdrop, live canvases and single-line labels.
// Copy them in the render frame, before WebGL discards its drawing buffer.
// Canvas text uses the loaded document fonts without re-fetching font subsets.
async function captureFrame(
  section: HTMLElement,
  width: number,
  height: number,
  background: string | null,
) {
  const deadline = performance.now() + 5000;
  while (
    section.isConnected &&
    section.querySelector("[data-transition-loading]")
  ) {
    if (performance.now() >= deadline)
      throw new Error("Scene is still loading");
    await frame();
  }
  // The global observer attaches lenses on the next animation frame.
  await frame();
  if (section.querySelector("[data-glass-loading]")) {
    const glassDeadline = performance.now() + 500;
    while (
      section.isConnected &&
      section.querySelector("[data-glass-loading]") &&
      performance.now() < glassDeadline
    )
      await frame();
    await frame();
  }
  if (!section.isConnected) throw new Error("Page changed during capture");

  const canvas = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");
  ctx.scale(canvas.width / width, canvas.height / height);
  if (background !== null) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    for (const backdrop of document.querySelectorAll<HTMLCanvasElement>(
      "canvas[data-page-background]",
    )) {
      ctx.drawImage(backdrop, 0, 0, width, height);
    }
  }
  ctx.fillStyle = getComputedStyle(section).backgroundColor;
  ctx.fillRect(0, 0, width, height);

  const layers = new Set([
    ...section.querySelectorAll<HTMLCanvasElement>(
      "canvas:not([data-liquid-ignore])",
    ),
    ...document.querySelectorAll<HTMLCanvasElement>(
      "canvas[data-transition-glass]:not([data-transition-persistent] *)",
    ),
  ]);
  for (const layer of layers) {
    if (
      layer.closest("[data-transition-persistent], .transition-host") ||
      (background === null && layer.hasAttribute("data-page-background"))
    )
      continue;
    const rect = layer.getBoundingClientRect();
    if (!rect.width || !rect.height || !layer.width || !layer.height) continue;
    if (
      rect.right <= 0 ||
      rect.bottom <= 0 ||
      rect.left >= width ||
      rect.top >= height
    )
      continue;
    const style = getComputedStyle(layer);
    if (style.visibility === "hidden" || style.opacity === "0") continue;
    ctx.globalAlpha = Number(style.opacity);
    ctx.drawImage(layer, rect.left, rect.top, rect.width, rect.height);
  }
  ctx.globalAlpha = 1;
  // Button color sits above the glass canvas and below its text.
  for (const button of section.querySelectorAll<HTMLElement>(
    ".liquid-button, [data-liquid-gl], .liquid-header, .liquid-navigation",
  )) {
    const rect = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    if (
      !rect.width ||
      !rect.height ||
      style.visibility === "hidden" ||
      style.opacity === "0"
    )
      continue;
    ctx.globalAlpha = Number(style.opacity);
    const radius = Math.min(
      rect.width / 2,
      rect.height / 2,
      style.borderTopLeftRadius.endsWith("%")
        ? (Math.min(rect.width, rect.height) *
            parseFloat(style.borderTopLeftRadius)) /
            100
        : parseFloat(style.borderTopLeftRadius) || 0,
    );
    paintShadow(ctx, rect, radius, style.boxShadow);
    ctx.fillStyle = style.backgroundColor;
    ctx.beginPath();
    ctx.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const range = document.createRange();
  const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim();
    if (!text || !node.parentElement) continue;
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const style = getComputedStyle(node.parentElement);
    if (
      rect.right <= 0 ||
      rect.bottom <= 0 ||
      rect.left >= width ||
      rect.top >= height ||
      style.visibility === "hidden" ||
      style.opacity === "0"
    )
      continue;
    ctx.globalAlpha = Number(style.opacity);
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.letterSpacing =
      style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
    ctx.fillStyle = style.color;
    ctx.textBaseline = "alphabetic";
    const metrics = ctx.measureText(text);
    const ascent =
      metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent =
      metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    ctx.fillText(
      text,
      rect.left,
      rect.top + (rect.height + ascent - descent) / 2,
    );
  }
  return canvas;
}

export async function capturePage(
  content: HTMLElement,
  host: HTMLElement,
  separateBackdrop = false,
) {
  await document.fonts.ready;
  if (!viewportMatches(content, host))
    throw new Error("Unsupported capture bounds");
  const width = host.clientWidth,
    height = host.clientHeight;
  // Preserve the document backdrop when the captured wrapper is transparent.
  let backgroundColor = "white";
  for (
    let node: HTMLElement | null = content;
    node;
    node = node.parentElement
  ) {
    const color = getComputedStyle(node).backgroundColor;
    if (color !== "transparent" && color !== "rgba(0, 0, 0, 0)") {
      backgroundColor = color;
      break;
    }
  }
  const section = content.querySelector<HTMLElement>("[data-transition-frame]");
  if (section) {
    const canvas = await captureFrame(
      section,
      width,
      height,
      separateBackdrop ? null : backgroundColor,
    );
    canvas.style.cssText = "display:block;width:100%;height:100%;";
    return canvas;
  }
  const { toCanvas, getFontEmbedCSS } = await import("html-to-image");
  const fontEmbedCSS = await getFontEmbedCSS(content);
  // The standalone SVG loses ancestor language hints used for font selection.
  const language = content.parentElement
    ?.closest("[lang]")
    ?.getAttribute("lang");
  const inheritLanguage = !content.hasAttribute("lang") && !!language;
  if (inheritLanguage) content.lang = language;
  let canvas: HTMLCanvasElement;
  try {
    canvas = await toCanvas(content, {
      width,
      height,
      fontEmbedCSS,
      backgroundColor,
    });
  } finally {
    if (inheritLanguage) content.removeAttribute("lang");
  }
  if (
    !viewportMatches(content, host) ||
    width !== host.clientWidth ||
    height !== host.clientHeight
  )
    throw new Error("Capture bounds changed");
  canvas.style.cssText = "display:block;width:100%;height:100%;";
  return canvas;
}
