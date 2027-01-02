import type { Preload } from "#lib/bootstrap/preload.ts";
import { createLandscape } from "#lib/hero/landscape.ts";
import type { Backend, Target, SceneBatch } from "../backends/types.ts";
import type { RenderSize } from "../viewport.ts";
import { MaterialTheme } from "../materials/theme.ts";
import { surfaceParams, surfaceRows, rectangleEnd } from "../materials/params.ts";
import { layoutImages } from "./images.ts";
import { GlyphAtlas } from "./text.ts";

type SceneFrame = RenderSize & {
  now: number;
  deltaTime: number;
  reduced: boolean;
};

// 풍경은 재방문에 대비해 유지하고 홈 밖에서는 갱신하지 않는다.
export class PageScene {
  readonly theme = new MaterialTheme();
  private active: Element | null = null;
  private landscape?: ReturnType<typeof createLandscape>;
  private atlas = new GlyphAtlas();
  private initialDecodes = new WeakMap<HTMLImageElement, { url: string; settled: boolean }>();
  private staticRasters = new Map<string, HTMLCanvasElement>();
  private batch?: SceneBatch;
  private batchScrollTop = 0;
  private dirty = true;
  private state: "waiting" | "moving" | "idle" = "waiting";
  private backend: Backend;
  private preload: Preload;
  private schedule: () => void;
  private isRevealed: () => boolean;

  constructor(backend: Backend, preload: Preload, schedule: () => void, isRevealed: () => boolean) {
    this.backend = backend;
    this.preload = preload;
    this.schedule = schedule;
    this.isRevealed = isRevealed;
  }

  private introProgress?: number;

  get ringReady() {
    return !this.isRevealed() && this.introProgress === 0;
  }

  revealLenses(params: Float32Array) {
    const progress = this.introProgress;
    if (progress === undefined) return;
    params[surfaceRows.tint * 4 + 3] *= progress;
    for (let i = surfaceRows.firstRectangle * 4; i < rectangleEnd * 4; i += 4) {
      params[i + 2] *= progress;
      params[i + 3] *= progress;
    }
  }

  deactivate() {
    this.active = null;
    this.reflow();
  }

  fontsChanged() {
    this.atlas.clear();
    this.reflow();
  }

  redraw() {
    this.dirty = true;
  }

  reflow() {
    this.batch = undefined;
    this.dirty = true;
  }

  private updateLandscape = () => {
    if (!this.active?.querySelector("[data-ring]")) return;
    this.dirty = true;
    this.schedule();
  };

  // complete는 다운로드만 보장한다. 디코딩 전의 빈 캔버스를 캐시하지 않는다.
  private imagesReady(root: Element) {
    let ready = true;
    for (const image of root.querySelectorAll<HTMLImageElement>("img[data-scene-image]")) {
      const url = image.currentSrc || image.src;
      if (!image.complete) {
        ready = false;
        continue;
      }
      if (!image.naturalWidth) continue;
      const current = this.initialDecodes.get(image);
      if (current?.url === url) {
        if (!current.settled) ready = false;
        continue;
      }

      ready = false;
      const request = { url, settled: false };
      this.initialDecodes.set(image, request);
      const finish = () => {
        request.settled = true;
        if (this.active !== root || this.initialDecodes.get(image) !== request) return;
        this.reflow();
        this.schedule();
      };
      void this.preload.decodeImage(url, image).then(finish, finish);
    }
    return ready;
  }

  render(root: Element, target: Target, frame: SceneFrame) {
    if (root !== this.active) {
      this.active = root;
      this.reflow();
    }
    if (!this.dirty) return this.state;

    if (!this.isRevealed() && (document.fonts.status === "loading" || !this.imagesReady(root))) {
      this.dirty = false;
      return (this.state = "waiting");
    }

    const { now, deltaTime, reduced, extra } = frame;
    const ring = root.querySelector("[data-ring]");
    let sky: number | undefined;
    this.state = "idle";
    if (ring) {
      this.landscape ??= createLandscape(
        this.backend.landscape(),
        this.backend.canvas,
        this.preload,
        this.updateLandscape,
        this.isRevealed,
      );
      this.state = this.landscape.draw(now, deltaTime, ring, extra);
      sky = this.landscape.night;
    }

    this.introProgress = ring ? this.landscape?.introProgress : undefined;

    const inkChanged = this.theme.advance(deltaTime, reduced, sky);
    if (inkChanged && this.batch) {
      this.batch.vertices = this.atlas.recolor(this.batch.vertices);
    }

    if (this.state === "waiting") {
      this.dirty = false;
      return this.state;
    }

    if (sky === undefined && this.theme.moving) {
      this.state = "moving";
    }
    this.dirty = this.state === "moving";

    const scrollTop = root.closest("[data-scrollport]")?.scrollTop ?? 0;
    if (!this.batch) {
      this.batchScrollTop = scrollTop;
      const { images, vertices } = layoutImages(root, frame, this.staticRasters);
      this.batch = {
        images,
        atlas: this.atlas,
        vertices: this.atlas.layout(root, frame, vertices),
      };
    }

    // 스크롤 중에는 기존 글자와 이미지 좌표를 그대로 쓰고 이동량만 GPU에 전달한다.
    const pass = ring ? "landscape" : "grid";
    const params = surfaceParams(
      root,
      frame,
      pass,
      this.theme.night,
      scrollTop - this.batchScrollTop,
    );
    this.revealLenses(params);
    let batch = this.batch;
    if (this.introProgress !== undefined) {
      // Home glyphs share the backdrop color at handoff.
      const vertices = batch.vertices.slice();
      for (let i = 4; i < vertices.length; i += 8) {
        for (let channel = 0; channel < 3; channel++) {
          const background = params[surfaceRows.background * 4 + channel];
          vertices[i + channel] =
            background + (vertices[i + channel] - background) * this.introProgress;
        }
      }
      batch = { ...batch, vertices };
    }
    this.backend.scene(target, params, batch);
    return this.state;
  }

  dispose() {
    this.deactivate();
    this.staticRasters.clear();
    this.theme.clear();
    const landscape = this.landscape;
    this.landscape = undefined;
    landscape?.dispose();
    this.atlas.image.width = this.atlas.image.height = 0;
  }
}
