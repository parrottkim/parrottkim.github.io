import { asset } from "$app/paths";
import type { AssetPath } from "$app/types";

export const assets = {
  ring: "images/image.png",
  terrain: "models/terrain.glb",
  compactTerrain: "models/terrain-mobile.glb",
  skybox: "models/skybox.glb",
  dawn: "hdri/qwantani_dawn_puresky_1k.hdr",
  moonrise: "hdri/qwantani_moonrise_puresky_1k.hdr",
} as const;

export function interestImage(image: string) {
  return asset(image as AssetPath);
}
