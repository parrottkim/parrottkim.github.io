declare module "liquid-gl" {
  export interface Lens {
    el: HTMLElement;
    destroy(): void;
    renderer: {
      canvas: HTMLCanvasElement;
      captureSnapshot(): Promise<boolean | undefined>;
      hasTexture: boolean;
      staticSnapshotCanvas?: HTMLCanvasElement;
      render?(): void;
      _updateDynamicVideos?(): boolean | void;
      _needsFrame?(...args: unknown[]): boolean;
      snapshotTarget: HTMLElement;
      scaleFactor: number;
      textureWidth: number;
      textureHeight: number;
      _videoSampleAreas?: Pick<DOMRect, "left" | "top" | "width" | "height">[];
      backend?: { uploadRegion(x: number, y: number, source: HTMLCanvasElement): void };
    } | null;
  }

  export default function liquidGL(options: {
    target: string;
    snapshot?: string;
    engine?: "auto" | "webgpu" | "webgl2" | "webgl";
    content?: false | string;
    tint?: string;
    resolution?: number;
    refraction?: number;
    bevelDepth?: number;
    bevelWidth?: number;
    frost?: number;
    aberration?: number;
    magnify?: number;
    shadow?: boolean;
    specular?: boolean;
    reveal?: "none" | "fade";
    tilt?: boolean;
    zIndex?: number;
    on?: { init: (instance: Lens) => void };
  }): Lens | Lens[] | undefined;
}
