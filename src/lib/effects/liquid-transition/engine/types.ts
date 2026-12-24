import type { Scene } from "../motion/scene.js";
import type { defaults } from "./studio.js";
export type RenderScene = Scene & { breakup: boolean; ink: HTMLCanvasElement };
export type Optics = typeof defaults;
export type StudioSettings = Optics &
  Partial<
    Pick<RenderScene, "motion" | "circles" | "count" | "breakup" | "offsets">
  >;
export type UniformValue = number | number[] | WebGLTexture | null | undefined;
export type Uniforms = Record<string, UniformValue>;
export interface ShaderSource {
  vertex: string;
  fragment: string;
}
export interface PassConfig {
  name: string;
  shader: ShaderSource;
  inputs?: Record<string, string>;
  outputToScreen?: boolean;
}
export interface UniformInfo {
  location: WebGLUniformLocation;
  type: number;
  value: UniformValue;
  isArray: false | { size: number };
}
export interface RenderBackend {
  readonly limit: number;
  render(
    width: number,
    height: number,
    dpr: number,
    scene: RenderScene,
    source: HTMLCanvasElement,
    revision: number,
  ): void;
  dispose(): void;
}
