import type { Vec3 } from "./types.js";
import { TEMPLE_LAYOUT, validateTempleSpawnSafety } from "./templeLayout.js";
import { resolveRegisteredAsset } from "./assetRegistry.js";
import { getWorldInteraction } from "./interactions.js";

export interface SpawnPoint { id: string; name: string; description: string; position: Vec3; yaw: number }
export interface RegionAssetDef {
  id: string;
  src: string;
  /** Disabled assets remain in the manifest for provenance but are not requested by the runtime. */
  enabled?: boolean;
  /** Optional identity link to the versioned asset registry. */
  registryId?: string;
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  /** Static trimesh collision is enabled by default for environment geometry. */
  collision?: boolean;
  /** Render the GLB. Set false for collision-only meshes that should remain invisible. */
  render?: boolean;
  /** Alternative visual representations, ordered from nearest to farthest. */
  lods?: [RegionAssetLodDef, RegionAssetLodDef, RegionAssetLodDef];
  /** Hide the asset beyond this camera distance (metres). */
  cullDistance?: number;
  /** Optional GPU-instanced placement transforms for static vegetation batches. */
  instances?: RegionAssetInstanceDef[];
  /** Optional authored world-space AABB occupied by this asset; used for overlap and spawn-clearance validation. */
  occupiedBounds?: { min: Vec3; max: Vec3 };
  /** Optional streaming chunk that owns this asset. Unassigned assets remain region-resident. */
  chunkId?: string;
}
export interface RegionAssetInstanceDef {
  position: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  /** Optional authored world-space AABB occupied by this instance. */
  occupiedBounds?: { min: Vec3; max: Vec3 };
}
export interface RegionAssetLodDef {
  src: string;
  /** Camera distance in metres at which this representation becomes active. */
  distance: number;
  /** Three.js LOD hysteresis fraction to reduce rapid switching at thresholds. */
  hysteresis?: number;
}

export interface RegionChunkDef {
  id: string;
  bounds: { min: Vec3; max: Vec3 };
  loadRadius: number;
  unloadRadius: number;
  priority?: number;
}

/** Collision-clearance areas reserved for player routes and world interactions. */
export interface RegionProtectedAreaDef {
  id: string;
  name: string;
  purpose: "walkway" | "spawn" | "interaction" | "water";
  /** Authored world-space AABB; asset occupiedBounds must not overlap this volume. */
  bounds: { min: Vec3; max: Vec3 };
}

export interface RegionDef {
  id: string;
  name: string;
  /** Hộp giới hạn AABB trong tọa độ thế giới (Y-up, mét). */
  bounds: { min: Vec3; max: Vec3 };
  spawns: SpawnPoint[];
  defaultSpawn: string;
  /** Asset GLB cần tải (đường dẫn dưới /assets). Rỗng = dùng placeholder. */
  assets: RegionAssetDef[];
  /** Region navigation mesh JSON, served under the web public assets root. */
  navmesh?: string;
  /** Keep the temporary blockout while real assets are integrated incrementally. */
  blockout?: boolean;
  /** Optional independently streamed groups. Existing regions without chunks retain legacy behavior. */
  chunks?: RegionChunkDef[];
  /** Reserved collision-clearance zones for routes, spawns and interactions. */
  protectedAreas?: RegionProtectedAreaDef[];
}

/** Manifest region. Thêm region mới = thêm một phần tử, không sửa hệ thống khác. */
export const REGIONS: Record<string, RegionDef> = {
  temple_complex: {
    id: "temple_complex",
    name: "Khuôn viên chùa",
    bounds: TEMPLE_LAYOUT.bounds,
    spawns: [
      { id: "main_entrance", name: "Tam Quan", description: "Cổng Tam Quan là ngưỡng bước vào không gian chùa. Hãy dừng lại quan sát bố cục cổng, mái và các chi tiết trang trí; ý nghĩa cụ thể của từng lối đi có thể khác nhau giữa các ngôi chùa.", ...TEMPLE_LAYOUT.spawns.mainEntrance },
      { id: "courtyard", name: "Sân chùa", description: "Sân chùa kết nối các công trình và tạo khoảng không cho sinh hoạt chung. Bạn có thể thong thả quan sát trục kiến trúc, hàng cây và khoảng sân trước khi tiến vào chính điện.", ...TEMPLE_LAYOUT.spawns.courtyard },
      { id: "main_hall", name: "Chính điện", description: "Chính điện thường là không gian thờ tự quan trọng của ngôi chùa. Khi tham quan, hãy giữ giọng nói nhỏ, tôn trọng người đang hành lễ và quan sát cách bố trí tôn tượng cùng bàn thờ.", ...TEMPLE_LAYOUT.spawns.mainHall },
      { id: "lotus_pond", name: "Hồ sen", description: "Hồ sen tạo nên một khoảng lắng giữa cảnh quan. Trong nhiều truyền thống Phật giáo, hoa sen gợi nhắc sự thanh khiết và khả năng vươn lên giữa bùn; hãy dành một chút thời gian quan sát mặt nước và nhịp chuyển động của lá.", ...TEMPLE_LAYOUT.spawns.lotusPond },
      { id: "bell_pavilion", name: "Lầu chuông", description: "Lầu chuông là một điểm dừng yên tĩnh trong khuôn viên. Hãy quan sát kết cấu mái và vị trí quả chuông; thao tác thỉnh chuông trong bản demo vẫn nằm ở chính điện.", position: [-34, 1.2, -8], yaw: Math.PI },
      { id: "drum_pavilion", name: "Lầu trống", description: "Lầu trống đối xứng với lầu chuông và mở rộng tuyến tham quan quanh sân chùa. Bạn có thể quan sát vị trí lầu trong trục kiến trúc rồi tiếp tục vòng dạo về khu tăng xá.", position: [34, 1.2, -8], yaw: Math.PI },
      { id: "monk_quarters", name: "Tăng xá", description: "Tăng xá là khu sinh hoạt của chư tăng. Điểm đến này gợi mở một vòng tham quan yên tĩnh bên rìa khuôn viên.", position: [-50, 1.2, 37], yaw: Math.PI },
      { id: "sutra_library", name: "Thư viện kinh", description: "Thư viện lưu giữ kinh sách và tư liệu Phật giáo. Hãy ghé thăm rồi quay lại trục sân chùa theo hướng dẫn trên HUD.", position: [50, 1.2, 37], yaw: Math.PI },
      { id: "stone_pagoda", name: "Tháp đá", description: "Tháp đá nằm trên lối dạo phía sau chính điện. Bạn có thể đánh dấu nơi này làm điểm đến và tự do khám phá quanh sườn núi.", position: [-30, 1.2, -47], yaw: Math.PI },
    ],
    defaultSpawn: "main_entrance",
    chunks: [
      { id: "temple_core", bounds: { min: [-16, -2, -34], max: [24, 18, 33] }, loadRadius: 42, unloadRadius: 56, priority: 10 },
      { id: "lotus_garden", bounds: { min: [-29, -2, -6], max: [-7, 8, 14] }, loadRadius: 28, unloadRadius: 36, priority: 4 },
      { id: "bell_pavilion", bounds: { min: [-41, -2, -25], max: [-27, 16, -11] }, loadRadius: 26, unloadRadius: 34, priority: 3 },
      { id: "drum_pavilion", bounds: { min: [27, -2, -25], max: [41, 16, -11] }, loadRadius: 26, unloadRadius: 34, priority: 3 },
      { id: "monk_quarters", bounds: { min: [-59, -2, 17], max: [-41, 18, 33] }, loadRadius: 26, unloadRadius: 34, priority: 2 },
      { id: "sutra_library", bounds: { min: [41, -2, 17], max: [59, 18, 33] }, loadRadius: 26, unloadRadius: 34, priority: 2 },
      { id: "stone_pagoda", bounds: { min: [-38, -2, -67], max: [-22, 30, -49] }, loadRadius: 24, unloadRadius: 32, priority: 2 },
      // Bamboo grove sits west of the temple core; give it a spatially accurate
      // chunk so it streams near its authored placement instead of piggybacking
      // on the central temple chunk.
      { id: "west_bamboo_grove", bounds: { min: [-48, -2, 1], max: [-40, 12, 11] }, loadRadius: 22, unloadRadius: 30, priority: 1 },
    ],
    assets: [
      {
        id: "hero_tam_quan",
        src: "/assets/environments/hero_tam_quan.glb",
        registryId: "hero_tam_quan",
        position: TEMPLE_LAYOUT.anchors.tamQuan,
        chunkId: "temple_core",
        // Keep the tested blockout collider until an authored collision GLB is accepted.
        collision: false,
      },
      {
        id: "hero_main_hall",
        src: "/assets/environments/hero_main_hall.glb",
        registryId: "hero_main_hall",
        position: TEMPLE_LAYOUT.anchors.mainHall,
        chunkId: "temple_core",
        // Keep the tested blockout collider until an authored collision GLB is accepted.
        collision: false,
      },
      { id: "prop_temple_bell", src: "/assets/props/bell_main.glb", registryId: "prop_temple_bell", position: getWorldInteraction("temple_bell")!.position, chunkId: "temple_core", collision: false },
      { id: "prop_buddha_statue", src: "/assets/props/buddha_statue.glb", registryId: "prop_buddha_statue", position: getWorldInteraction("buddha_statue")!.position, rotation: [0, Math.PI, 0], chunkId: "temple_core", collision: false },
      { id: "prop_incense_burner", src: "/assets/props/incense_burner.glb", registryId: "prop_incense_burner", position: getWorldInteraction("incense_burner")!.position, chunkId: "temple_core", collision: false },
      { id: "prop_altar_main", src: "/assets/props/altar_main.glb", registryId: "prop_altar_main", position: getWorldInteraction("main_altar")!.position, chunkId: "temple_core", collision: false },
      {
        id: "hero_bodhi_tree",
        src: "/assets/vegetation/hero_bodhi_tree.glb",
        registryId: "hero_bodhi_tree",
        position: TEMPLE_LAYOUT.anchors.bodhiTree,
        scale: [0.92, 0.92, 0.92],
        occupiedBounds: { min: [10, 0, 19], max: [22, 11, 31] },
        chunkId: "temple_core",
        collision: false,
      },
      {
        id: "lotus_ecosystem",
        src: "/assets/vegetation/lotus_ecosystem.glb",
        registryId: "lotus_ecosystem",
        position: TEMPLE_LAYOUT.anchors.lotusPondVegetation,
        chunkId: "lotus_garden",
        collision: false,
      },
      {
        id: "bamboo_grove",
        registryId: "bamboo_grove",
        src: "/assets/vegetation/bamboo.glb",
        position: [-44, 0.72, 6],
        // Source geometry is ~502 units tall; 0.01 normalizes it to ~5 m within the 6.28 m placement envelope.
        scale: [0.01, 0.01, 0.01],
        occupiedBounds: { min: [-46, 0.72, 4], max: [-42, 7, 8] },
        chunkId: "west_bamboo_grove",
        collision: false,
      },
      {
        id: "robinia_trees",
        registryId: "robinia_tree",
        src: "/assets/vegetation/tree_robinia.glb",
        // The tracked file is a Git LFS pointer to a 210 MB payload, not a directly usable GLB.
        // Keep the placements and procedural fallback until an optimized payload is committed.
        enabled: false,
        collision: false,
        instances: [
          { position: [-34, 0, 13], rotation: [0, 0.4, 0], scale: [1.15, 1.15, 1.15] },
          { position: [35, 0, 12], rotation: [0, 2.8, 0], scale: [1.08, 1.08, 1.08] },
          { position: [-28, 0, -39], rotation: [0, 1.2, 0], scale: [0.88, 0.88, 0.88] },
          { position: [29, 0, -40], rotation: [0, 3.1, 0], scale: [0.96, 0.96, 0.96] },
          { position: [-56, 0, -18], rotation: [0, 0.8, 0], scale: [1.05, 1.05, 1.05] },
          { position: [56, 0, -15], rotation: [0, 2.4, 0], scale: [1.1, 1.1, 1.1] },
          { position: [-70, 0.977, 38], rotation: [0, 1.6, 0], scale: [1.08, 1.08, 1.08] },
          { position: [-83, 2.475, 18], rotation: [0, 2.2, 0], scale: [0.92, 0.92, 0.92] },
          { position: [-72, 0.004, -8], rotation: [0, 4.1, 0], scale: [1.18, 1.18, 1.18] },
          { position: [-86, 6.35, -34], rotation: [0, 3.6, 0], scale: [1.02, 1.02, 1.02] },
          { position: [-69, 2.326, -48], rotation: [0, 5.2, 0], scale: [0.88, 0.88, 0.88] },
          { position: [-42, 0, 43], rotation: [0, 0.7, 0], scale: [1.12, 1.12, 1.12] },
          { position: [-18, 0, 48], rotation: [0, 2.1, 0], scale: [0.96, 0.96, 0.96] },
          { position: [18, 0, 49], rotation: [0, 3.5, 0], scale: [1.04, 1.04, 1.04] },
          { position: [43, 0, 43], rotation: [0, 4.7, 0], scale: [1.16, 1.16, 1.16] },
          { position: [70, 1.096, 39], rotation: [0, 5.8, 0], scale: [0.94, 0.94, 0.94] },
          { position: [84, 2.793, 17], rotation: [0, 1.1, 0], scale: [1.12, 1.12, 1.12] },
          { position: [72, 0.006, -9], rotation: [0, 2.6, 0], scale: [1, 1, 1] },
          { position: [86, 6.208, -34], rotation: [0, 4.3, 0], scale: [1.2, 1.2, 1.2] },
          { position: [68, 2.001, -48], rotation: [0, 5.4, 0], scale: [0.9, 0.9, 0.9] },
          { position: [-40, 0, -52], rotation: [0, 0.2, 0], scale: [1.04, 1.04, 1.04] },
          { position: [40, 0, -53], rotation: [0, 3.8, 0], scale: [1.1, 1.1, 1.1] },
        ],
      },
      {
        id: "bilberry_bushes",
        src: "/assets/vegetation/bilberry-bush.glb",
        collision: false,
        instances: [
          { position: [-30, 0, 18], scale: [0.8, 0.8, 0.8] },
          { position: [-38, 0, 18], rotation: [0, 1.2, 0], scale: [0.72, 0.72, 0.72] },
          { position: [-24, 0, -43], rotation: [0, 2.1, 0], scale: [0.76, 0.76, 0.76] },
          { position: [24, 0, -44], rotation: [0, 0.8, 0], scale: [0.78, 0.78, 0.78] },
          { position: [-60, 0, -22], rotation: [0, 2.8, 0], scale: [0.82, 0.82, 0.82] },
          { position: [60, 0, -20], rotation: [0, 1.7, 0], scale: [0.82, 0.82, 0.82] },
          { position: [-76, 1.1, 28], rotation: [0, 4.2, 0], scale: [0.86, 0.86, 0.86] },
          { position: [-90, 3.1, 8], rotation: [0, 2.3, 0], scale: [0.72, 0.72, 0.72] },
          { position: [-78, 0.2, -18], rotation: [0, 5.1, 0], scale: [0.8, 0.8, 0.8] },
          { position: [-91, 6.5, -42], rotation: [0, 0.5, 0], scale: [0.78, 0.78, 0.78] },
          { position: [-74, 2.5, -57], rotation: [0, 3.3, 0], scale: [0.84, 0.84, 0.84] },
          { position: [-50, 0, 50], rotation: [0, 1.8, 0], scale: [0.72, 0.72, 0.72] },
          { position: [-25, 0, 56], rotation: [0, 4.4, 0], scale: [0.8, 0.8, 0.8] },
          { position: [25, 0, 56], rotation: [0, 2.5, 0], scale: [0.8, 0.8, 0.8] },
          { position: [50, 0, 50], rotation: [0, 5.3, 0], scale: [0.74, 0.74, 0.74] },
          { position: [78, 1.5, 30], rotation: [0, 0.9, 0], scale: [0.82, 0.82, 0.82] },
          { position: [91, 3.3, 8], rotation: [0, 3.8, 0], scale: [0.76, 0.76, 0.76] },
          { position: [80, 0.2, -20], rotation: [0, 2.7, 0], scale: [0.8, 0.8, 0.8] },
          { position: [91, 6.3, -42], rotation: [0, 1.4, 0], scale: [0.78, 0.78, 0.78] },
          { position: [76, 2.2, -57], rotation: [0, 4.8, 0], scale: [0.84, 0.84, 0.84] },
        ],
      },
      {
        id: "fizz_sea_animal",
        registryId: "fizz_sea_animal",
        src: "/assets/animal/fizz_sea.glb",
        // This payload contains an m_Bruce_Dance character preview, not a sea animal; never mount it as Fizz.
        enabled: false,
        position: [-18, 0.12, 39],
        scale: [0.8, 0.8, 0.8],
        occupiedBounds: { min: [-20, 0.12, 37], max: [-16, 3, 41] },
        collision: false,
      },
      { id: "district_bell_pavilion", src: "/assets/environments/district_bell_pavilion.glb", registryId: "district_bell_pavilion", position: TEMPLE_LAYOUT.anchors.bellPavilion, chunkId: "bell_pavilion", collision: false },
      { id: "district_drum_pavilion", src: "/assets/environments/district_drum_pavilion.glb", registryId: "district_drum_pavilion", position: TEMPLE_LAYOUT.anchors.drumPavilion, chunkId: "drum_pavilion", collision: false },
      { id: "district_monk_quarters", src: "/assets/environments/district_monk_quarters.glb", registryId: "district_monk_quarters", position: TEMPLE_LAYOUT.anchors.monkQuarters, chunkId: "monk_quarters", collision: false },
      { id: "district_sutra_library", src: "/assets/environments/district_sutra_library.glb", registryId: "district_sutra_library", position: TEMPLE_LAYOUT.anchors.sutraLibrary, chunkId: "sutra_library", collision: false },
      { id: "district_stone_pagoda", src: "/assets/environments/district_stone_pagoda.glb", registryId: "district_stone_pagoda", position: TEMPLE_LAYOUT.anchors.stonePagoda, chunkId: "stone_pagoda", collision: false },
    ],
    navmesh: "/assets/navmesh/temple_complex.json",
    // Reserve player routes and interaction clearances before placing collision-enabled GLBs.
    // Bounds are world-space Y-up metres and describe blocking footprints, not foliage canopies.
    protectedAreas: [
      { id: "main_walkway", name: "Trục đi bộ Tam Quan – sân – chính điện", purpose: "walkway", bounds: { min: [-2.4, -0.5, -25], max: [2.4, 2.8, 23] } },
      { id: "meditation_clearance", name: "Khoảng trống tương tác thiền", purpose: "interaction", bounds: { min: [-2.2, -0.5, 3.8], max: [2.2, 2.8, 8.2] } },
      { id: "lotus_pond", name: "Mặt hồ sen và vùng đệm", purpose: "water", bounds: { min: [-26.5, -2, -4.5], max: [-9.5, 2, 12.5] } },
      { id: "tam_quan_spawn", name: "Khoảng an toàn điểm xuất hiện Tam Quan", purpose: "spawn", bounds: { min: [-1.6, -0.5, 18.4], max: [1.6, 2.8, 21.6] } },
      { id: "courtyard_spawn", name: "Khoảng an toàn điểm xuất hiện sân chùa", purpose: "spawn", bounds: { min: [-1.6, -0.5, -1.6], max: [1.6, 2.8, 1.6] } },
      { id: "main_hall_spawn", name: "Khoảng an toàn điểm xuất hiện chính điện", purpose: "spawn", bounds: { min: [-1.6, -0.5, -23.6], max: [1.6, 2.8, -20.4] } },
    ],
    blockout: true,
  },
};

export const DEFAULT_REGION_ID = "temple_complex";
export const getRegion = (id: string): RegionDef | undefined => REGIONS[id];


export interface RegionManifestIssue {
  regionId: string;
  path: string;
  message: string;
}

const isFiniteVec3 = (value: unknown): value is Vec3 =>
  Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === "number" && Number.isFinite(part));

/**
 * Validate region metadata without requiring any Blender/GLB files.
 * This is deliberately a data-contract check, not an asset/runtime validator.
 */
type UnknownRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isValidManifestVec3 = (value: unknown): value is Vec3 =>
  Array.isArray(value) && value.length === 3 &&
  value.every((part) => typeof part === "number" && Number.isFinite(part));
const isValidAabb = (value: unknown): value is { min: Vec3; max: Vec3 } => {
  if (!isRecord(value)) return false;
  const min = value.min;
  const max = value.max;
  if (!isValidManifestVec3(min) || !isValidManifestVec3(max)) return false;
  return min.every((part, axis) => part < max[axis]!);
};
const aabbsOverlap = (a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }) =>
  a.min.every((value, axis) => value < b.max[axis]!) &&
  a.max.every((value, axis) => value > b.min[axis]!);
const aabbInside = (inner: { min: Vec3; max: Vec3 }, outerMin: Vec3, outerMax: Vec3) =>
  inner.min.every((value, axis) => value >= outerMin[axis]!) &&
  inner.max.every((value, axis) => value <= outerMax[axis]!);

/** Validate untrusted region data without dereferencing malformed nested values. */
export function validateRegionManifest(input: unknown): RegionManifestIssue[] {
  const issues: RegionManifestIssue[] = [];
  const add = (regionId: string, path: string, message: string) =>
    issues.push({ regionId, path, message });
  if (!isRecord(input)) {
    add("<manifest>", "regions", "region manifest must be an object keyed by region id");
    return issues;
  }

  const regionIds = new Set<string>();
  for (const [key, rawRegion] of Object.entries(input)) {
    if (!isRecord(rawRegion)) {
      add(key, "region", "region entry must be an object");
      continue;
    }
    const id = typeof rawRegion.id === "string" && rawRegion.id.trim() ? rawRegion.id : key;
    if (typeof rawRegion.id !== "string" || !rawRegion.id.trim()) add(id, "id", "region id must be a non-empty string");
    if (key !== id) add(id, "id", "registry key \"" + key + "\" does not match region.id");
    if (regionIds.has(id)) add(id, "id", "duplicate region id \"" + id + "\"");
    regionIds.add(id);

    const bounds = isRecord(rawRegion.bounds) ? rawRegion.bounds : null;
    const regionMin = bounds && isValidManifestVec3(bounds.min) ? bounds.min : null;
    const regionMax = bounds && isValidManifestVec3(bounds.max) ? bounds.max : null;
    let boundsValid = false;
    if (regionMin === null || regionMax === null) {
      add(id, "bounds", "bounds min/max must be finite 3D vectors");
    } else {
      boundsValid = true;
      for (let axis = 0; axis < 3; axis += 1) {
        if (regionMin[axis]! >= regionMax[axis]!) {
          add(id, "bounds[" + axis + "]", "minimum must be lower than maximum");
          boundsValid = false;
        }
      }
    }

    const spawnIds = new Set<string>();
    const safeSpawns: SpawnPoint[] = [];
    if (!Array.isArray(rawRegion.spawns)) {
      add(id, "spawns", "spawns must be an array");
    } else {
      if (rawRegion.spawns.length === 0) add(id, "spawns", "region must define at least one spawn point");
      for (const [index, rawSpawn] of rawRegion.spawns.entries()) {
        const path = "spawns[" + index + "]";
        if (!isRecord(rawSpawn)) {
          add(id, path, "spawn must be an object");
          continue;
        }
        const spawnId = typeof rawSpawn.id === "string" ? rawSpawn.id : "";
        if (!spawnId.trim()) add(id, path + ".id", "spawn id cannot be empty");
        if (spawnIds.has(spawnId)) add(id, path + ".id", "duplicate spawn id \"" + spawnId + "\"");
        if (spawnId) spawnIds.add(spawnId);
        if (typeof rawSpawn.name !== "string") add(id, path + ".name", "spawn name must be a string");
        if (typeof rawSpawn.description !== "string") add(id, path + ".description", "spawn description must be a string");
        const position = isValidManifestVec3(rawSpawn.position) ? rawSpawn.position : null;
        if (!position) {
          add(id, path + ".position", "spawn position must be a finite 3D vector");
        } else if (boundsValid && regionMin && regionMax) {
          const outside = position.some((value, axis) => value < regionMin[axis]! || value > regionMax[axis]!);
          if (outside) add(id, path + ".position", "spawn position is outside region bounds");
        }
        const yaw = typeof rawSpawn.yaw === "number" && Number.isFinite(rawSpawn.yaw) ? rawSpawn.yaw : null;
        if (yaw === null) add(id, path + ".yaw", "spawn yaw must be finite");
        if (spawnId && typeof rawSpawn.name === "string" &&
            typeof rawSpawn.description === "string" && position && yaw !== null) {
          safeSpawns.push({ id: spawnId, name: rawSpawn.name, description: rawSpawn.description, position, yaw });
        }
      }
    }
    if (safeSpawns.length) {
      try {
        for (const message of validateTempleSpawnSafety(safeSpawns, id)) add(id, "spawns", message);
      } catch {
        add(id, "spawns", "spawn safety validation could not process malformed spawn data");
      }
    }
    if (typeof rawRegion.defaultSpawn !== "string" || !spawnIds.has(rawRegion.defaultSpawn)) {
      add(id, "defaultSpawn", "default spawn must reference an existing spawn id");
    }

    const protectedAreas: Array<{ id: string; path: string; bounds: { min: Vec3; max: Vec3 } }> = [];
    if (rawRegion.protectedAreas !== undefined) {
      if (!Array.isArray(rawRegion.protectedAreas)) {
        add(id, "protectedAreas", "protectedAreas must be an array when provided");
      } else {
        const protectedAreaIds = new Set<string>();
        for (const [index, rawArea] of rawRegion.protectedAreas.entries()) {
          const path = "protectedAreas[" + index + "]";
          if (!isRecord(rawArea)) {
            add(id, path, "protected area must be an object");
            continue;
          }
          const areaId = typeof rawArea.id === "string" ? rawArea.id : "";
          if (!areaId.trim()) add(id, path + ".id", "protected area id cannot be empty");
          if (protectedAreaIds.has(areaId)) add(id, path + ".id", "duplicate protected area id \"" + areaId + "\"");
          if (areaId) protectedAreaIds.add(areaId);
          if (typeof rawArea.name !== "string" || !rawArea.name.trim()) add(id, path + ".name", "protected area name must be a non-empty string");
          if (!["walkway", "spawn", "interaction", "water"].includes(String(rawArea.purpose))) {
            add(id, path + ".purpose", "protected area purpose is invalid");
          }
          if (!isValidAabb(rawArea.bounds)) {
            add(id, path + ".bounds", "protected area bounds must be a finite, non-empty world-space AABB");
          } else {
            const areaBounds = rawArea.bounds;
            if (boundsValid && regionMin && regionMax && !aabbInside(areaBounds, regionMin, regionMax)) {
              add(id, path + ".bounds", "protected area bounds extend outside region bounds");
            }
            if (areaId) protectedAreas.push({ id: areaId, path, bounds: areaBounds });
          }
        }
      }
    }

    const chunkIds = new Set<string>();
    const chunks = rawRegion.chunks === undefined ? [] : rawRegion.chunks;
    if (!Array.isArray(chunks)) {
      add(id, "chunks", "chunks must be an array when provided");
    } else {
      for (const [index, rawChunk] of chunks.entries()) {
        const path = "chunks[" + index + "]";
        if (!isRecord(rawChunk)) {
          add(id, path, "chunk must be an object");
          continue;
        }
        const chunkId = typeof rawChunk.id === "string" ? rawChunk.id : "";
        if (!chunkId.trim()) add(id, path + ".id", "chunk id cannot be empty");
        if (chunkIds.has(chunkId)) add(id, path + ".id", "duplicate chunk id \"" + chunkId + "\"");
        if (chunkId) chunkIds.add(chunkId);
        const chunkBounds = isRecord(rawChunk.bounds) ? rawChunk.bounds : null;
        const chunkMin = chunkBounds && isValidManifestVec3(chunkBounds.min) ? chunkBounds.min : null;
        const chunkMax = chunkBounds && isValidManifestVec3(chunkBounds.max) ? chunkBounds.max : null;
        if (!chunkMin || !chunkMax) {
          add(id, path + ".bounds", "chunk bounds must contain finite 3D min/max vectors");
        } else {
          for (let axis = 0; axis < 3; axis += 1) {
            if (chunkMin[axis]! >= chunkMax[axis]!) add(id, path + ".bounds[" + axis + "]", "chunk minimum must be lower than maximum");
            if (boundsValid && regionMin && regionMax &&
                (chunkMin[axis]! < regionMin[axis]! || chunkMax[axis]! > regionMax[axis]!)) {
              add(id, path + ".bounds[" + axis + "]", "chunk bounds must be contained by region bounds");
            }
          }
        }
        if (typeof rawChunk.loadRadius !== "number" || !Number.isFinite(rawChunk.loadRadius) || rawChunk.loadRadius <= 0) {
          add(id, path + ".loadRadius", "chunk load radius must be finite and positive");
        }
        if (typeof rawChunk.unloadRadius !== "number" || !Number.isFinite(rawChunk.unloadRadius) ||
            typeof rawChunk.loadRadius !== "number" || rawChunk.unloadRadius <= rawChunk.loadRadius) {
          add(id, path + ".unloadRadius", "chunk unload radius must exceed load radius");
        }
        if (rawChunk.priority !== undefined &&
            (typeof rawChunk.priority !== "number" || !Number.isFinite(rawChunk.priority))) {
          add(id, path + ".priority", "chunk priority must be finite");
        }
      }
    }

    const assetIds = new Set<string>();
    const occupiedVolumes: Array<{ path: string; bounds: { min: Vec3; max: Vec3 } }> = [];
    if (!Array.isArray(rawRegion.assets)) {
      add(id, "assets", "assets must be an array");
    } else {
      for (const [index, rawAsset] of rawRegion.assets.entries()) {
        const path = "assets[" + index + "]";
        if (!isRecord(rawAsset)) {
          add(id, path, "asset must be an object");
          continue;
        }
        if (rawAsset.enabled !== undefined && typeof rawAsset.enabled !== "boolean") {
          add(id, path + ".enabled", "asset enabled flag must be boolean");
        }
        if (rawAsset.collision !== undefined && typeof rawAsset.collision !== "boolean") {
          add(id, path + ".collision", "asset collision flag must be boolean");
        }
        const assetId = typeof rawAsset.id === "string" ? rawAsset.id : "";
        if (!assetId.trim()) add(id, path + ".id", "asset id cannot be empty");
        if (assetIds.has(assetId)) add(id, path + ".id", "duplicate asset id \"" + assetId + "\"");
        if (assetId) assetIds.add(assetId);
        const validAssetPath = (value: unknown) =>
          typeof value === "string" && value.startsWith("/assets/") && value.toLowerCase().endsWith(".glb");
        if (!validAssetPath(rawAsset.src)) add(id, path + ".src", "asset src must be an absolute /assets/*.glb path");
        if (rawAsset.registryId !== undefined) {
          if (typeof rawAsset.registryId !== "string" || !rawAsset.registryId.trim()) {
            add(id, path + ".registryId", "registryId must be a non-empty asset registry ID");
          } else {
            const registered = resolveRegisteredAsset(rawAsset.registryId);
            if (!registered) {
              add(id, path + ".registryId", `unknown asset registry ID "${rawAsset.registryId}"`);
            } else if (!registered.variants.some((variant) => variant.uri === rawAsset.src)) {
              add(id, path + ".src", "asset src must match a URI in its registered asset variants");
            }
          }
        }
        if (rawAsset.chunkId !== undefined &&
            (typeof rawAsset.chunkId !== "string" || !chunkIds.has(rawAsset.chunkId))) {
          add(id, path + ".chunkId", "asset chunkId must reference a chunk in this region");
        }
        for (const name of ["position", "rotation", "scale"] as const) {
          if (rawAsset[name] !== undefined && !isValidManifestVec3(rawAsset[name])) {
            add(id, path + "." + name, "transform must be a finite 3D vector");
          }
        }
        if (isValidManifestVec3(rawAsset.position) && boundsValid && regionMin && regionMax &&
            rawAsset.position.some((value, axis) => value < regionMin[axis]! || value > regionMax[axis]!)) {
          add(id, path + ".position", "asset origin is outside region bounds");
        }
        if (isValidManifestVec3(rawAsset.scale) && rawAsset.scale.some((value) => value <= 0)) {
          add(id, path + ".scale", "asset scale components must be positive");
        }
        const collisionEnabled = rawAsset.collision !== false && rawAsset.enabled !== false;
        const hasInstances = Array.isArray(rawAsset.instances) && rawAsset.instances.length > 0;
        if (collisionEnabled && !hasInstances && rawAsset.occupiedBounds === undefined) {
          add(id, path + ".occupiedBounds", "collision-enabled asset requires an authored occupiedBounds footprint");
        }
        if (rawAsset.occupiedBounds !== undefined) {
          if (!isValidAabb(rawAsset.occupiedBounds)) {
            add(id, path + ".occupiedBounds", "occupied bounds must be a finite, non-empty world-space AABB");
          } else {
            const occupiedBounds = rawAsset.occupiedBounds;
            if (boundsValid && regionMin && regionMax && !aabbInside(occupiedBounds, regionMin, regionMax)) {
              add(id, path + ".occupiedBounds", "occupied bounds extend outside region bounds");
            }
            occupiedVolumes.push({ path: path + ".occupiedBounds", bounds: occupiedBounds });
            for (const area of protectedAreas) {
              if (aabbsOverlap(occupiedBounds, area.bounds)) {
                add(id, path + ".occupiedBounds", "occupied volume overlaps protected area \"" + area.id + "\"");
              }
            }
            for (const [spawnIndex, spawn] of safeSpawns.entries()) {
              if (spawn.position.every((value, axis) => value >= occupiedBounds.min[axis]! && value <= occupiedBounds.max[axis]!)) {
                add(id, "spawns[" + spawnIndex + "].position", "spawn point is inside an asset occupied volume");
              }
            }
          }
        }
        if (rawAsset.lods !== undefined) {
          if (!Array.isArray(rawAsset.lods)) {
            add(id, path + ".lods", "asset LODs must be an array");
          } else {
            let previousDistance = -1;
            for (const [lodIndex, rawLod] of rawAsset.lods.entries()) {
              const lodPath = path + ".lods[" + lodIndex + "]";
              if (!isRecord(rawLod)) {
                add(id, lodPath, "LOD must be an object");
                continue;
              }
              if (!validAssetPath(rawLod.src)) add(id, lodPath + ".src", "LOD src must be an absolute /assets/*.glb path");
              if (typeof rawLod.distance !== "number" || !Number.isFinite(rawLod.distance) ||
                  rawLod.distance <= 0 || rawLod.distance <= previousDistance) {
                add(id, lodPath + ".distance", "LOD distances must be finite, positive and strictly increasing");
              } else previousDistance = rawLod.distance;
              if (rawLod.hysteresis !== undefined &&
                  (typeof rawLod.hysteresis !== "number" || !Number.isFinite(rawLod.hysteresis) ||
                   rawLod.hysteresis < 0 || rawLod.hysteresis >= 1)) {
                add(id, lodPath + ".hysteresis", "LOD hysteresis must be in the range [0, 1)");
              }
            }
          }
        }
        if (rawAsset.instances !== undefined) {
          if (!Array.isArray(rawAsset.instances)) {
            add(id, path + ".instances", "asset instances must be an array");
          } else {
            for (const [instanceIndex, rawInstance] of rawAsset.instances.entries()) {
              const instancePath = path + ".instances[" + instanceIndex + "]";
              if (!isRecord(rawInstance)) {
                add(id, instancePath, "asset instance must be an object");
                continue;
              }
              if (collisionEnabled && rawInstance.occupiedBounds === undefined) {
                add(id, instancePath + ".occupiedBounds", "collision-enabled instance requires an authored occupiedBounds footprint");
              }
              if (!isValidManifestVec3(rawInstance.position)) {
                add(id, instancePath + ".position", "instance position must be a finite 3D vector");
              } else if (boundsValid && regionMin && regionMax &&
                  rawInstance.position.some((value, axis) => value < regionMin[axis]! || value > regionMax[axis]!)) {
                add(id, instancePath + ".position", "instance origin is outside region bounds");
              }
              if (rawInstance.rotation !== undefined && !isValidManifestVec3(rawInstance.rotation)) add(id, instancePath + ".rotation", "instance rotation must be a finite 3D vector");
              if (rawInstance.occupiedBounds !== undefined) {
                if (!isValidAabb(rawInstance.occupiedBounds)) {
                  add(id, instancePath + ".occupiedBounds", "occupied bounds must be a finite, non-empty world-space AABB");
                } else {
                  const occupiedBounds = rawInstance.occupiedBounds;
                  if (boundsValid && regionMin && regionMax && !aabbInside(occupiedBounds, regionMin, regionMax)) {
                    add(id, instancePath + ".occupiedBounds", "occupied bounds extend outside region bounds");
                  }
                  occupiedVolumes.push({ path: instancePath + ".occupiedBounds", bounds: occupiedBounds });
                  for (const area of protectedAreas) {
                    if (aabbsOverlap(occupiedBounds, area.bounds)) {
                      add(id, instancePath + ".occupiedBounds", "occupied volume overlaps protected area \"" + area.id + "\"");
                    }
                  }
                  for (const [spawnIndex, spawn] of safeSpawns.entries()) {
                    if (spawn.position.every((value, axis) => value >= occupiedBounds.min[axis]! && value <= occupiedBounds.max[axis]!)) {
                      add(id, "spawns[" + spawnIndex + "].position", "spawn point is inside an asset instance occupied volume");
                    }
                  }
                }
              }
              if (rawInstance.rotation !== undefined && !isValidManifestVec3(rawInstance.rotation)) add(id, instancePath + ".rotation", "instance rotation must be a finite 3D vector");
              if (rawInstance.scale !== undefined && !isValidManifestVec3(rawInstance.scale)) {
                add(id, instancePath + ".scale", "instance scale must be a finite 3D vector");
              } else if (isValidManifestVec3(rawInstance.scale) && rawInstance.scale.some((value) => value <= 0)) {
                add(id, instancePath + ".scale", "instance scale components must be positive");
              }
            }
          }
        }
        if (rawAsset.cullDistance !== undefined &&
            (typeof rawAsset.cullDistance !== "number" || !Number.isFinite(rawAsset.cullDistance) || rawAsset.cullDistance <= 0)) {
          add(id, path + ".cullDistance", "asset cull distance must be finite and positive");
        }
      }
      for (let left = 0; left < occupiedVolumes.length; left += 1) {
        for (let right = left + 1; right < occupiedVolumes.length; right += 1) {
          const a = occupiedVolumes[left]!;
          const b = occupiedVolumes[right]!;
          if (aabbsOverlap(a.bounds, b.bounds)) {
            add(id, b.path, "occupied volume overlaps " + a.path);
          }
        }
      }
    }
    if (rawRegion.navmesh !== undefined &&
        (typeof rawRegion.navmesh !== "string" || !rawRegion.navmesh.startsWith("/assets/navmesh/"))) {
      add(id, "navmesh", "navmesh path must be under /assets/navmesh/");
    }
  }
  return issues;
}
