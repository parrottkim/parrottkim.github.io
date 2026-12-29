import type { RenderSize } from "../viewport.ts";

function textColor(style: CSSStyleDeclaration) {
  return style.color
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map((value) => Number(value) / 255);
}

// 줄바꿈과 양방향 배치는 브라우저가 처리하고 글리프 마스크만 아틀라스에 넣는다.
export class GlyphAtlas {
  readonly image = document.createElement("canvas");
  private ctx = this.image.getContext("2d")!;
  private entries = new Map<
    string,
    { x: number; y: number; w: number; h: number; left: number; top: number }
  >();
  private x = 0;
  private y = 0;
  private row = 0;
  revision = 0;
  private runs: { element: Element; first: number; end: number }[] = [];

  constructor() {
    this.image.width = this.image.height = 2048;
    if (!this.ctx) {
      throw Error("Font rasterizer unavailable");
    }
  }

  // 정점 버퍼가 바뀌면 양쪽 백엔드가 글자를 재측정하지 않고 색상만 다시 올린다.
  recolor(vertices: Float32Array<ArrayBuffer>) {
    const next = vertices.slice();
    for (const { element, first, end } of this.runs) {
      const color = textColor(getComputedStyle(element));
      for (let i = first + 4; i < end; i += 8) {
        next.set(color, i);
      }
    }
    return next;
  }

  clear() {
    this.ctx.clearRect(0, 0, this.image.width, this.image.height);
    this.x = this.y = this.row = 0;
    this.entries.clear();
    this.revision++;
  }

  private glyph(run: string, dpr: number) {
    const context = this.ctx;
    const key = JSON.stringify([context.font, context.letterSpacing, context.direction, run, dpr]);
    const cached = this.entries.get(key);
    if (cached) return cached;
    const metrics = context.measureText(run);
    const left = Math.ceil(metrics.actualBoundingBoxLeft * dpr) + 2;
    const ascent = Math.ceil(metrics.actualBoundingBoxAscent * dpr) + 2;
    const w = left + Math.ceil(metrics.actualBoundingBoxRight * dpr) + 2;
    const h = ascent + Math.ceil(metrics.actualBoundingBoxDescent * dpr) + 2;
    if (this.x + w > this.image.width) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    if (this.y + h > this.image.height || w > this.image.width) {
      throw new RangeError("Glyph atlas full");
    }

    const x = this.x;
    const y = this.y;
    this.x += w;
    this.row = Math.max(this.row, h);
    context.setTransform(dpr, 0, 0, dpr, x + left, y + ascent);
    // 브라우저가 합자와 대체 글꼴을 함께 조판한 결과를 캐시한다.
    context.fillText(run, 0, 0);
    context.resetTransform();
    const entry = {
      x,
      y,
      w,
      h,
      left,
      top: ascent - ((metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) * dpr) / 2,
    };
    this.entries.set(key, entry);
    this.revision++;
    return entry;
  }

  layout(
    root: Element,
    size: RenderSize,
    imageVertices: number[],
    retry = true,
  ): Float32Array<ArrayBuffer> {
    const { width, height, dpr, extra } = size;
    const context = this.ctx;
    const locale = document.documentElement.lang;
    const words = new Intl.Segmenter(locale, { granularity: "word" });
    const characters = new Intl.Segmenter(locale, { granularity: "grapheme" });
    const range = document.createRange();
    const vertices = imageVertices.slice();
    this.runs.length = 0;

    try {
      for (const element of root.querySelectorAll("[data-scene-text]")) {
        const node = Array.from(element.childNodes).find(
          (child) => child.nodeType === Node.TEXT_NODE,
        );
        if (!node) continue;

        const style = getComputedStyle(element);
        const color = textColor(style);
        context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        context.textAlign = "left";
        context.direction = style.direction === "rtl" ? "rtl" : "ltr";
        context.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;

        // 한글과 줄이 바뀐 단어는 글자별로 브라우저에서 위치를 읽는다.
        const runs: { text: string; rect: DOMRect }[] = [];
        for (const { segment, index } of words.segment(node.textContent ?? "")) {
          if (!segment.trim()) continue;

          range.setStart(node, index);
          range.setEnd(node, index + segment.length);
          const rects = range.getClientRects();
          if (rects.length <= 1 && !/\p{Script=Hangul}/u.test(segment)) {
            if (rects[0]?.width) {
              runs.push({ text: segment, rect: rects[0] });
            }
            continue;
          }

          for (const character of characters.segment(segment)) {
            const start = index + character.index;
            range.setStart(node, start);
            range.setEnd(node, start + character.segment.length);
            const rect = range.getClientRects()[0];
            if (rect?.width) {
              runs.push({ text: character.segment, rect });
            }
          }
        }

        // 측정한 위치에 맞춰 글자별 정점을 추가한다.
        const first = vertices.length;
        for (const { text, rect } of runs) {
          const glyph = this.glyph(text, dpr);
          const left = Math.round(rect.left * dpr) - glyph.left;
          const top = Math.round((rect.top + extra + rect.height / 2) * dpr - glyph.top);

          for (const [u, v] of corners) {
            const x = (left + u * glyph.w) / dpr;
            const y = (top + v * glyph.h) / dpr;
            vertices.push(
              (2 * x) / width - 1,
              1 - (2 * y) / height,
              (glyph.x + u * glyph.w) / this.image.width,
              (glyph.y + v * glyph.h) / this.image.height,
              ...color,
              1,
            );
          }
        }
        this.runs.push({ element, first, end: vertices.length });
      }

      return new Float32Array(vertices);
    } catch (error) {
      if (!retry || !(error instanceof RangeError)) {
        throw error;
      }

      // 캐시가 가득 찼으면 현재 화면의 글자만 다시 채운다.
      this.clear();
      return this.layout(root, size, imageVertices, false);
    }
  }
}

const corners = [
  [0, 0],
  [1, 0],
  [0, 1],
  [0, 1],
  [1, 0],
  [1, 1],
];
