import * as THREE from "three";


export interface TempleStairTread {
  centerZ: number;
  topY: number;
  meshCenterY: number;
  colliderCenterY: number;
  width: number;
  depth: number;
  thickness: number;
  colliderHalfHeight: number;
}

/** Shared visual/physics dimensions for the six main-hall steps. */
export function resolveTempleStairTread(index: number): TempleStairTread | null {
  if (!Number.isInteger(index) || index < 0 || index >= 6) return null;
  return {
    centerZ: 7.2 + index * 0.85,
    topY: 0.8 - index * 0.12,
    meshCenterY: 0.8 - index * 0.12 - 0.12 / 2,
    colliderCenterY: 0.8 - index * 0.12 - 0.08,
    width: 3.4,
    depth: 1.05,
    thickness: 0.12,
    // A small overlap between adjacent fixed colliders removes hairline seams.
    colliderHalfHeight: 0.08,
  };
}

export interface CurvedRoofOptions {
  width: number;
  depth: number;
  rise: number;
  eaveDrop?: number;
  segmentsX?: number;
  segmentsZ?: number;
  cornerLift?: number;
}

/** Builds a shallow, upturned temple roof surface with a stable +Y normal. */
export function createCurvedRoofGeometry(options: CurvedRoofOptions): THREE.BufferGeometry {
  const {
    width, depth, rise, eaveDrop = 0.18,
    segmentsX = 32, segmentsZ = 16, cornerLift = 0.65,
  } = options;
  const safeWidth = Math.max(0.1, Number.isFinite(width) ? width : 0.1);
  const safeDepth = Math.max(0.1, Number.isFinite(depth) ? depth : 0.1);
  const safeRise = Math.max(0, Number.isFinite(rise) ? rise : 0);
  const sx = Math.max(2, Math.floor(segmentsX));
  const sz = Math.max(2, Math.floor(segmentsZ));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= sz; iz += 1) {
    const v = iz / sz;
    const z = (v - 0.5) * safeDepth;
    for (let ix = 0; ix <= sx; ix += 1) {
      const u = ix / sx;
      const x = (u - 0.5) * safeWidth;
      const nx = Math.abs((u - 0.5) * 2);
      const nz = Math.abs((v - 0.5) * 2);
      const arch = safeRise * (1 - nx * nx);
      const liftedCorners = cornerLift * Math.pow(nx, 6) + cornerLift * 0.24 * Math.pow(nz, 6);
      const edgeFalloff = eaveDrop * Math.pow(Math.max(nx, nz), 3);
      positions.push(x, arch + liftedCorners - edgeFalloff, z);
      uvs.push(u * 4, v * 4);
    }
  }

  for (let iz = 0; iz < sz; iz += 1) {
    for (let ix = 0; ix < sx; ix += 1) {
      const a = iz * (sx + 1) + ix;
      const b = a + 1;
      const c = a + sx + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Deterministic foliage mass with irregular lobes instead of a perfect primitive sphere. */
export function createOrganicCanopyGeometry(radius = 1, detail = 2, seed = 1): THREE.BufferGeometry {
  const safeRadius = Math.max(0.1, Number.isFinite(radius) ? radius : 1);
  const geometry = new THREE.IcosahedronGeometry(safeRadius, Math.max(0, Math.min(4, Math.floor(detail))));
  const positions = geometry.getAttribute("position");
  const direction = new THREE.Vector3();
  for (let index = 0; index < positions.count; index += 1) {
    direction.set(positions.getX(index), positions.getY(index), positions.getZ(index)).normalize();
    const broad = Math.sin(direction.x * 5.1 + seed * 1.7) * Math.cos(direction.z * 4.3 - seed * 0.9);
    const fine = Math.sin(direction.y * 8.2 + direction.x * 3.4 + seed * 2.1);
    const lobes = Math.sin(Math.atan2(direction.z, direction.x) * 5 + direction.y * 3 + seed) * 0.035;
    const radial = 1 + broad * 0.065 + fine * 0.025 + lobes;
    positions.setXYZ(
      index,
      direction.x * safeRadius * radial,
      direction.y * safeRadius * radial,
      direction.z * safeRadius * radial,
    );
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Deterministic weathered rock silhouette with broken planes and a flattened contact base. */
export function createOrganicRockGeometry(seed = 1, detail = 1): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, Math.max(0, Math.min(3, Math.floor(detail))));
  const positions = geometry.getAttribute("position");
  const direction = new THREE.Vector3();
  for (let index = 0; index < positions.count; index += 1) {
    direction.set(positions.getX(index), positions.getY(index), positions.getZ(index)).normalize();
    const broad = Math.sin(direction.x * 4.7 + seed * 1.3) * Math.cos(direction.z * 5.3 - seed);
    const fracture = Math.sin((direction.x + direction.y * 0.7) * 11 + seed * 2.4) * 0.045;
    const radial = 1 + broad * 0.11 + fracture;
    const lowerFlatten = direction.y < -0.35 ? 1 - Math.abs(direction.y + 0.35) * 0.12 : 1;
    positions.setXYZ(
      index,
      direction.x * radial,
      Math.max(-0.62, direction.y * radial * lowerFlatten),
      direction.z * radial,
    );
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Slightly wandering trunk axis with natural taper and buttressed lower profile. */
export function createOrganicTrunkGeometry(
  height: number,
  radiusTop: number,
  radiusBottom: number,
  seed = 1,
  radialSegments = 12,
  heightSegments = 8,
): THREE.BufferGeometry {
  const safeHeight = Math.max(0.5, Number.isFinite(height) ? height : 1);
  const geometry = new THREE.CylinderGeometry(
    Math.max(0.04, radiusTop),
    Math.max(radiusTop, radiusBottom),
    safeHeight,
    Math.max(6, Math.floor(radialSegments)),
    Math.max(2, Math.floor(heightSegments)),
  );
  const positions = geometry.getAttribute("position");
  for (let index = 0; index < positions.count; index += 1) {
    const y = positions.getY(index);
    const t = y / safeHeight + 0.5;
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const flare = 1 + (1 - t) * 0.12;
    positions.setXYZ(
      index,
      x * flare + Math.sin(t * 2.4 + seed) * 0.1 * t,
      y,
      z * flare + Math.cos(t * 1.8 + seed * 0.7) * 0.075 * t,
    );
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Deterministic low-frequency mountain mass with irregular ridgelines. */
export function createMountainGeometry(
  width: number,
  depth: number,
  height: number,
  seed: number,
  segments = 28,
): THREE.BufferGeometry {
  const sx = Math.max(4, Math.floor(segments));
  const sz = Math.max(4, Math.floor(segments));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const hash = (x: number, z: number) => {
    const value = Math.sin((x + seed * 13.17) * 127.1 + (z - seed * 3.71) * 311.7) * 43758.5453;
    return (value - Math.floor(value)) * 2 - 1;
  };

  for (let iz = 0; iz <= sz; iz += 1) {
    const v = iz / sz;
    for (let ix = 0; ix <= sx; ix += 1) {
      const u = ix / sx;
      const nx = u * 2 - 1;
      const nz = v * 2 - 1;
      const radial = Math.max(0, 1 - Math.pow(nx * nx * 0.78 + nz * nz, 1.25));
      // Hash normalized coordinates so every LOD samples the same underlying mountain shape.
      const ridges = 0.78 + 0.12 * hash(nx, nz) + 0.08 * Math.sin((nx + seed) * 5.2) * Math.cos((nz - seed) * 4.1);
      const y = Math.max(0, height * radial * ridges);
      positions.push((u - 0.5) * width, y, (v - 0.5) * depth);
      uvs.push(u * 3, v * 3);
    }
  }

  for (let iz = 0; iz < sz; iz += 1) {
    for (let ix = 0; ix < sx; ix += 1) {
      const a = iz * (sx + 1) + ix;
      const b = a + 1;
      const c = a + sx + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function terrainSmoothstep(edge0: number, edge1: number, value: number): number {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Rolling Vietnamese upland terrain that leaves the temple basin and its fixed
 * gameplay route level. The outer map rises gradually into forested ridges.
 */
export function resolveCinematicTerrainHeight(x: number, z: number): number {
  const radius = Math.hypot(x, z);
  const uplift = terrainSmoothstep(72, 122, radius) * 15.5;
  const ridgeMask = terrainSmoothstep(82, 108, radius);
  const ridges = (
    Math.sin(x * 0.043 + Math.sin(z * 0.027) * 2.2) +
    Math.sin(z * 0.061 + x * 0.018) * 0.55 +
    Math.sin((x + z) * 0.105) * 0.18
  ) * 2.25 * ridgeMask;
  const gullies = Math.sin(x * 0.018 - z * 0.026) * Math.cos(z * 0.031) * 1.05 * ridgeMask;
  return Math.max(0, uplift + ridges + gullies);
}

/** High detail render mesh; a separate coarser copy can drive static collision. */
export function createCinematicTerrainGeometry(segments = 80): THREE.BufferGeometry {
  const side = Math.max(16, Math.floor(segments));
  const halfSize = 125;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const lowland = new THREE.Color("#586849");
  const upland = new THREE.Color("#6f7769");
  const exposedStone = new THREE.Color("#74756c");
  const color = new THREE.Color();

  for (let iz = 0; iz <= side; iz += 1) {
    const v = iz / side;
    const z = (v - 0.5) * halfSize * 2;
    for (let ix = 0; ix <= side; ix += 1) {
      const u = ix / side;
      const x = (u - 0.5) * halfSize * 2;
      const height = resolveCinematicTerrainHeight(x, z);
      const slopeX = (resolveCinematicTerrainHeight(x + 1.5, z) - resolveCinematicTerrainHeight(x - 1.5, z)) / 3;
      const slopeZ = (resolveCinematicTerrainHeight(x, z + 1.5) - resolveCinematicTerrainHeight(x, z - 1.5)) / 3;
      const slope = Math.hypot(slopeX, slopeZ);
      color.copy(lowland).lerp(upland, terrainSmoothstep(2, 15, height) * 0.62);
      color.lerp(exposedStone, THREE.MathUtils.clamp(slope * 0.22 + height * 0.012, 0, 0.6));
      positions.push(x, height, z);
      uvs.push(x / 16, z / 16);
      colors.push(color.r, color.g, color.b);
    }
  }

  for (let iz = 0; iz < side; iz += 1) {
    for (let ix = 0; ix < side; ix += 1) {
      const a = iz * (side + 1) + ix;
      const b = a + 1;
      const c = a + side + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function tiledSurfaceNoise(seed: number, x: number, y: number, dimension: number): number {
  const octave = (cells: number, salt: number) => {
    const px = x / dimension * cells;
    const py = y / dimension * cells;
    const x0 = Math.floor(px), y0 = Math.floor(py);
    const tx0 = px - x0, ty0 = py - y0;
    const fade = (value: number) => value * value * (3 - 2 * value);
    const tx = fade(tx0), ty = fade(ty0);
    const lattice = (ix: number, iy: number) => {
      const wx = ((ix % cells) + cells) % cells;
      const wy = ((iy % cells) + cells) % cells;
      const value = Math.sin((wx + seed * 17.13 + salt) * 127.1 + (wy - seed * 3.71) * 311.7) * 43758.5453;
      return (value - Math.floor(value)) * 2 - 1;
    };
    const top = THREE.MathUtils.lerp(lattice(x0, y0), lattice(x0 + 1, y0), tx);
    const bottom = THREE.MathUtils.lerp(lattice(x0, y0 + 1), lattice(x0 + 1, y0 + 1), tx);
    return THREE.MathUtils.lerp(top, bottom, ty);
  };
  return octave(2, 1) * 0.5 + octave(6, 7) * 0.28 + octave(18, 13) * 0.15 + octave(54, 23) * 0.07;
}

/** Tileable multi-scale soil grain for broad terrain, without obvious tiny repeats. */
export function createSurfaceNoiseTexture(seed: number, size = 128): THREE.DataTexture {
  const dimension = Math.max(8, Math.floor(size));
  const data = new Uint8Array(dimension * dimension * 4);
  for (let y = 0; y < dimension; y += 1) {
    for (let x = 0; x < dimension; x += 1) {
      const value = Math.max(0, Math.min(255, Math.round(128 + tiledSurfaceNoise(seed, x, y, dimension) * 82)));
      const offset = (y * dimension + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, dimension, dimension, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}


/**
 * Derives a tangent-space normal map from the same deterministic procedural
 * height field used by the surface noise. Values are encoded in [0, 1].
 */
export function createSurfaceNormalTexture(seed: number, size = 128, strength = 2.2): THREE.DataTexture {
  const dimension = Math.max(8, Math.floor(size));
  const safeStrength = Number.isFinite(strength) ? Math.max(0, Math.min(8, strength)) : 2.2;
  const heightAt = (x: number, y: number) => tiledSurfaceNoise(seed, (x + dimension) % dimension, (y + dimension) % dimension, dimension);
  const data = new Uint8Array(dimension * dimension * 4);
  for (let y = 0; y < dimension; y += 1) {
    for (let x = 0; x < dimension; x += 1) {
      const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * safeStrength;
      const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * safeStrength;
      const length = Math.sqrt(dx * dx + dy * dy + 1);
      const offset = (y * dimension + x) * 4;
      data[offset] = Math.round(((-dx / length) * 0.5 + 0.5) * 255);
      data[offset + 1] = Math.round(((-dy / length) * 0.5 + 0.5) * 255);
      data[offset + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, dimension, dimension, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}


/** One-batch meadow geometry: deterministic low-poly blades for browser-friendly grass patches. */
export function createGrassPatchGeometry(
  width: number,
  depth: number,
  count: number,
  seed: number,
): THREE.BufferGeometry {
  const tuftCount = Math.max(0, Math.floor(count));
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const random = (index: number, salt: number) => {
    const value = Math.sin((index + seed * 17.13) * 127.1 + salt * 311.7) * 43758.5453;
    return value - Math.floor(value);
  };

  for (let i = 0; i < tuftCount; i += 1) {
    const x = (random(i, 1) - 0.5) * Math.max(0, width - 0.2);
    const z = (random(i, 2) - 0.5) * Math.max(0, depth - 0.2);
    const baseAngle = random(i, 3) * Math.PI * 2;
    const bladeWidth = 0.045 + random(i, 4) * 0.045;
    const bladeHeight = 0.1 + random(i, 5) * 0.22;
    const lean = (random(i, 6) - 0.5) * 0.12;
    const green = 0.72 + random(i, 7) * 0.24;

    // Two crossed, tapered blades per tuft reduce the flat-card appearance.
    for (let plane = 0; plane < 2; plane += 1) {
      const angle = baseAngle + plane * Math.PI * 0.5;
      const dx = Math.cos(angle) * bladeWidth;
      const dz = Math.sin(angle) * bladeWidth;
      const base = positions.length / 3;
      positions.push(
        x - dx, 0.008, z - dz,
        x + dx, 0.008, z + dz,
        x + lean * 0.55 - dx * 0.54, bladeHeight * 0.58, z - lean * 0.2 - dz * 0.54,
        x + lean, bladeHeight, z - lean * 0.45,
      );
      colors.push(
        0.36 * green, 0.52 * green, 0.28 * green,
        0.42 * green, 0.61 * green, 0.31 * green,
        0.54 * green, 0.73 * green, 0.39 * green,
        0.62 * green, 0.79 * green, 0.46 * green,
      );
      uvs.push(0, 0, 1, 0, 0.34, 0.56, 0.5, 1);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
