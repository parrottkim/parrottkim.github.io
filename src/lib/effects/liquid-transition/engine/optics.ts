import { glass } from "../config.ts";
import type { Scene } from "../motion/transition-scene.ts";
const defaults = {
  thickness: glass.thickness.px,
  distance: glass.refraction.distance,
  ior: Math.max(1, glass.refraction.index),
  dispersion: glass.dispersion,
  fresnel: glass.reflection.fresnel,
  fresnelRange: 30,
  fresnelHardness: glass.roughness,
  glare: glass.reflection.glare,
  glareRange: 30,
  glareHardness: glass.roughness,
  glareConvergence: 0.625 * (1 - glass.roughness),
  glareOpposite: 0.8,
  angle: 0,
  darkWidth: 1,
  darkFactor: 0.6,
  darkSoftness: 0,
  darkFade: 0.67,
  darkRange: 0.75,
  shadow: 0.15,
  shadowExpand: 25,
};

export function opticsFor(scene: Scene) {
  return {
    ...defaults,
    glare: defaults.glare * (1.1 - 0.5 * glass.roughness),
    shadow: defaults.shadow * scene.shadow,
  };
}
