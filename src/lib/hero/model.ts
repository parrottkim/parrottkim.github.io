import { Mesh, MeshStandardMaterial, type Group, type Texture } from "three";

export function createTerrain(source: Group, anisotropy: number) {
  const root = source.clone();
  const materials = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const textures = new Map<Texture, Texture>();

  function withAnisotropy(source: Texture | null) {
    if (!source || source.anisotropy === anisotropy) return source;
    let texture = textures.get(source);
    if (!texture) {
      texture = source.clone();
      texture.anisotropy = anisotropy;
      textures.set(source, texture);
    }
    return texture;
  }

  // Renderer retirement releases GPU buffers without disposing shared geometry.
  root.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    const source = mesh.material;
    let material = materials.get(source);
    if (!material) {
      material = source.clone();
      material.map = withAnisotropy(source.map);
      material.normalMap = withAnisotropy(source.normalMap);
      materials.set(source, material);
    }
    mesh.material = material;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });

  return {
    root,
    get materials() {
      return materials.values();
    },
    dispose() {
      root.removeFromParent();
      for (const material of materials.values()) material.dispose();
      for (const texture of textures.values()) texture.dispose();
      materials.clear();
      textures.clear();
    },
  };
}

export type TerrainInstance = ReturnType<typeof createTerrain>;
