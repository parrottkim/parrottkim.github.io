import type { GlyphAtlas } from "../scenes/text.ts";
import type { Scene } from "#lib/effects/liquid-transition/motion/transition-scene.ts";
import type { WebGLRenderer } from "three";

export type Target = 0 | 1 | 2;
export type Params = Float32Array<ArrayBuffer>;
export type SceneBatch = { atlas: GlyphAtlas; vertices: Params; images: HTMLCanvasElement[] };

export interface Backend {
  canvas: HTMLCanvasElement;
  landscape(): WebGLRenderer;
  resize(width: number, height: number): void;
  scene(output: Target, params: Params, batch: SceneBatch): void;
  transition(previous: Target, next: Target, output: Target, motion: Scene, dpr: number): void;
  composite(source: Target, controls: Params): void;
  dispose(): void;
}
