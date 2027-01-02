import { asset } from "$app/paths";
import { createContext } from "svelte";
import { Mesh, Texture, type Group, type Material } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { assets, interestImage } from "./assets.ts";

function cached<T>(cache: Map<string, Promise<T>>, url: string, load: () => Promise<T>) {
  const existing = cache.get(url);
  if (existing) return existing;
  const request = Promise.resolve().then(load);
  cache.set(url, request);
  void request.catch(() => cache.delete(url));
  return request;
}

export function createPreload() {
  const images = new Map<string, Promise<HTMLImageElement>>();
  const models = new Map<string, Promise<Group>>();
  const environments = new Map<string, Promise<Texture>>();
  let modelLoader: GLTFLoader | undefined;
  let hdrLoader: HDRLoader | undefined;
  let activeHeroLeases = 0;
  let disposed = false;

  function decodeImage(source: string, image?: HTMLImageElement) {
    if (disposed) return Promise.reject(Error("Preload disposed"));
    const url = new URL(source, document.baseURI).href;
    return cached(images, url, async () => {
      const element = image ?? new Image();
      if (!image) element.src = url;
      if (element.loading === "lazy") element.loading = "eager";
      await element.decode();
      return element;
    });
  }

  async function preparePage(
    interests: readonly { image: string }[],
    onProgress: (percent: number) => void,
  ) {
    if (disposed) return;
    const requests = new Set<Promise<unknown>>([document.fonts.ready]);
    const photos = interests.map(
      ({ image }) => new URL(interestImage(image), document.baseURI).href,
    );
    for (const image of document.images) {
      const source = image.currentSrc || image.src;
      if (!source) continue;
      const url = new URL(source, document.baseURI).href;
      if (
        image.loading === "lazy" &&
        !photos.includes(url) &&
        !image.hasAttribute("data-scene-image")
      )
        continue;
      requests.add(decodeImage(url, image));
    }
    for (const url of photos) requests.add(decodeImage(url));
    let settled = 0;
    await Promise.all(
      Array.from(requests, async (request) => {
        try {
          await request;
        } catch (error) {
          if (!disposed) console.warn("Page resource unavailable", error);
        }
        if (!disposed) onProgress((++settled / requests.size) * 100);
      }),
    );
  }

  function leaseHero(compact: boolean) {
    if (disposed) throw Error("Preload disposed");
    activeHeroLeases++;
    let released = false;

    function model(url: string) {
      return cached(models, url, async () => {
        modelLoader ??= new GLTFLoader();
        return (await modelLoader.loadAsync(url)).scene;
      });
    }

    function lighting(dark: boolean) {
      if (released || disposed) return Promise.reject(Error("Hero resources unavailable"));
      const url = asset(dark ? assets.moonrise : assets.dawn);
      return cached(environments, url, () => {
        hdrLoader ??= new HDRLoader();
        return hdrLoader.loadAsync(url);
      });
    }

    const terrain = model(asset(compact ? assets.compactTerrain : assets.terrain));
    const skybox = model(asset(assets.skybox));
    const surface = decodeImage(asset(assets.ring));
    // Prepare both environments for the existing day/night transition.
    void lighting(false);
    void lighting(true);

    return {
      terrain,
      skybox,
      surface,
      lighting,
      release() {
        if (released) return;
        released = true;
        activeHeroLeases--;
        retire();
      },
    };
  }

  function retire() {
    if (!disposed || activeHeroLeases) return;
    const seen = new WeakSet<object>();
    function once<T extends object>(value: T, release: (value: T) => void) {
      if (seen.has(value)) return;
      seen.add(value);
      release(value);
    }
    // Geometry and decoded pixels outlive every scene borrowing them.
    for (const request of models.values()) {
      void request.then(
        (root) => {
          root.traverse((mesh) => {
            if (!(mesh instanceof Mesh)) return;
            once(mesh.geometry, (geometry) => geometry.dispose());
            const materials: Material[] = Array.isArray(mesh.material)
              ? mesh.material
              : [mesh.material];
            for (const material of materials) {
              for (const value of Object.values(material)) {
                if (!(value instanceof Texture)) continue;
                once(value, (texture) => texture.dispose());
                if (typeof value.image?.close === "function")
                  once(value.image, (image) => image.close());
              }
              once(material, (material) => material.dispose());
            }
          });
        },
        () => {},
      );
    }
    for (const request of environments.values()) {
      void request.then(
        (texture) => once(texture, (texture) => texture.dispose()),
        () => {},
      );
    }
    models.clear();
    environments.clear();
  }

  return {
    preparePage,
    decodeImage,
    leaseHero,
    dispose() {
      disposed = true;
      images.clear();
      retire();
    },
  };
}

export type Preload = ReturnType<typeof createPreload>;
export const [getPreload, setPreload] = createContext<Preload>();
