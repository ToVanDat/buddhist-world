import { TextureLoader, DataTexture, RGBAFormat, SRGBColorSpace, UnsignedByteType, type Texture } from "three";
import { useEffect, useState } from "react";

const smokeTextureUrl = "/assets/textures/vfx/smoke_atmosphere_alpha.png";
let bundledSmokeTexture: Texture | null = null;
let textureLoadStarted = false;
export const isBundledSmokeTexture = (texture: Texture) => texture === bundledSmokeTexture;

/** Small tile-free soft smoke sprite shared by incense and distant mist particles. */
export function createSmokeTexture(): DataTexture {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const ny = (y / (size - 1) - 0.5) * 2;
      const radius = Math.sqrt(nx * nx * 0.78 + ny * ny);
      const edge = Math.max(0, 1 - radius * radius);
      const cloudNoise = 0.72 + 0.14 * Math.sin(x * 0.29 + y * 0.13) * Math.sin(y * 0.23 - x * 0.17)
        + 0.08 * Math.sin(x * 0.61 + y * 0.47);
      const offset = (y * size + x) * 4;
      pixels[offset] = 255;
      pixels[offset + 1] = 255;
      pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(Math.max(0, Math.min(1, Math.pow(edge, 1.45) * cloudNoise)) * 255);
    }
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Load the artist-authored smoke sprite when available, retaining a procedural fallback. */
export function loadSmokeTexture(onLoad?: (texture: Texture) => void): Texture {
  if (bundledSmokeTexture) return bundledSmokeTexture;
  if (!textureLoadStarted && typeof Image !== "undefined") {
    textureLoadStarted = true;
    new TextureLoader().load(smokeTextureUrl, (texture) => {
      texture.colorSpace = SRGBColorSpace;
      texture.needsUpdate = true;
      bundledSmokeTexture = texture;
      onLoad?.(texture);
    }, undefined, () => {
      // Keep procedural texture if the optional image is missing or malformed.
    });
  }
  return createSmokeTexture();
}

export function useSmokeTexture(): Texture {
  const [fallback] = useState(() => createSmokeTexture());
  const [texture, setTexture] = useState<Texture>(() => bundledSmokeTexture ?? fallback);
  useEffect(() => {
    if (bundledSmokeTexture) {
      setTexture(bundledSmokeTexture);
      return;
    }
    if (!textureLoadStarted) {
      textureLoadStarted = true;
      new TextureLoader().load(smokeTextureUrl, (loaded) => {
        loaded.colorSpace = SRGBColorSpace;
        loaded.needsUpdate = true;
        bundledSmokeTexture = loaded;
        setTexture(loaded);
      });
    }
  }, []);
  return texture;
}
