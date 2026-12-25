# Buddhist World — GLB and Navmesh Static Audit

- Audit date: 2026-12-21
- Audited branch: `feature/phase1-foundation-hardening`
- Source commit: `ca3d12eaf931862bd85718acf243ec6fe91fdfe3`
- Scope: seven temple-building GLBs and `apps/web/public/assets/navmesh/temple_complex.json`.
- Method: read the committed binary GLB payloads and parse their GLB v2 headers/JSON chunks; independently apply the repository navmesh validator's structural, winding, slope, edge-manifold and neighbor-reciprocity checks to the committed JSON.
- Limitation: this is a static payload/metadata audit. It does not prove in-browser appearance, texture fidelity, world-space placement after runtime transforms, collision fit, walkability, or performance on target hardware.

## GLB payload integrity and complexity

All seven files have a valid `glTF` magic header, GLB version 2, a declared total length equal to the actual committed byte length, and a parseable JSON chunk. All images are embedded PNGs. No external image URIs or required glTF extensions were declared in the parsed asset metadata.

| Asset | Size (MiB) | Primitives | Vertices | Indices | Materials | Embedded PNGs | Node translation |
|---|---:|---:|---:|---:|---:|---:|---|
| `hero_tam_quan.glb` | 5.13 | 8 | 94,164 | 188,304 | 8 | 24 | [0, 0, -20] |
| `hero_main_hall.glb` | 5.85 | 9 | 116,140 | 238,860 | 9 | 27 | [0, 0, 22] |
| `district_bell_pavilion.glb` | 4.73 | 8 | 76,484 | 142,428 | 8 | 24 | [22, 0, -48] |
| `district_drum_pavilion.glb` | 4.94 | 8 | 79,593 | 147,792 | 8 | 24 | [38, 0, -48] |
| `district_monk_quarters.glb` | 4.74 | 9 | 77,153 | 148,188 | 9 | 27 | [-22, 0, -48] |
| `district_sutra_library.glb` | 4.74 | 9 | 81,016 | 156,288 | 9 | 27 | [0, 0, -48] |
| `district_stone_pagoda.glb` | 5.13 | 8 | 83,822 | 140,832 | 8 | 24 | [-40, 0, -48] |
| **Total** | **35.25** | **59** | **608,372** | **1,162,692** | **59** | **177** | — |

The seven assets contain 387,564 indexed triangles in aggregate (indices / 3). Each building is exported as one glTF node and one mesh with multiple material primitives. This is a useful draw-call/per-asset baseline, not a GPU performance measurement.

## Transform and anchor consistency

The mesh accessor bounds are stored in the Blender-export coordinate frame. Each GLB's root node translation offsets those bounds back to a local model footprint centered near the origin. This matters because `RegionContent` subsequently applies the region manifest's world-space anchor to the GLB root group.

After applying the GLB node translation, the static local bounds are:

| Asset | Local X bounds (m) | Local Y bounds (m) | Local Z bounds (m) |
|---|---:|---:|---:|
| Tam Quan | [-7.95, 7.95] | [0, 9.60] | [-5.21, 5.21] |
| Main hall | [-12.75, 12.75] | [0, 10.90] | [-10.51, 8.91] |
| Bell pavilion | [-4.50, 4.50] | [0, 7.50] | [-4.26, 4.26] |
| Drum pavilion | [-4.50, 4.50] | [0, 7.50] | [-4.26, 4.26] |
| Monk quarters | [-8.00, 8.00] | [0, 6.90] | [-5.26, 6.03] |
| Sutra library | [-7.00, 7.00] | [0, 7.60] | [-5.06, 5.06] |
| Stone pagoda | [-2.95, 2.95] | [0, 9.56] | [-2.71, 2.71] |

The inverse node translations correspond to the expected Blender scene offsets; when combined with the manifest anchors, the asset roots are placed at the intended world anchors. This is consistent with the authored coordinate convention, but a browser screenshot/world-space visual check is still required to accept final alignment.

## Navmesh structural audit

File: `apps/web/public/assets/navmesh/temple_complex.json`

- Version: 1
- Coordinate system: `Y_UP_METERS`
- Maximum slope: 42 degrees
- Vertices: 145
- Triangles/polygons: 222
- Static checks: **0 errors** across finite 3D vertices, valid triangle references, non-degenerate upward-facing triangles, slope threshold, non-manifold edge detection, reciprocal neighbor links, and shared-edge neighbor consistency.

Passing these checks does not prove the navmesh follows the actual rendered ground, avoids all water/building footprints, or provides continuous routes between every destination. Those require runtime route probes and visual inspection.

## Acceptance status

- GLB container integrity: **PASS** for all seven audited files.
- Embedded image payload presence: **PASS** (177 embedded PNG image entries across the seven files).
- Static navmesh structure: **PASS** (0 structural errors).
- Visual/cultural quality, PBR fidelity, texture appearance, scale in browser, and overlap: **NOT ACCEPTED — requires browser visual QA**.
- Building collision fit, door clearance, stairs, player movement and navigation: **NOT ACCEPTED — requires physics/runtime QA**.
- Frame time, draw calls, GPU memory, and target-device performance: **NOT ACCEPTED — requires profiling**.

Do not use this report as a substitute for the P0 human acceptance checklist. Update it only when new evidence is collected.


## Other committed GLB inventory

A second static pass inspected the remaining GLBs in the runtime asset tree:

| Asset | Size | Static structure | Findings |
|---|---:|---|---|
| `char_main_monk.glb` | 1.65 MiB | 9 nodes, 1 mesh, 7 primitives, 1 skin, 21 images | 8 named clips: idle, jump, pray, rest, run, talk, walk, work. |
| `altar_main.glb` | 76.9 KiB | 11 nodes/meshes/primitives, 4 materials | Static prop. |
| `bell_main.glb` | 115.2 KiB | 10 nodes/meshes/primitives, 6 materials | Static prop. |
| `buddha_statue.glb` | 152.3 KiB | 10 nodes/meshes/primitives, 4 materials | Static prop. |
| `incense_burner.glb` | 96.7 KiB | 9 nodes/meshes/primitives, 5 materials | Static prop. |
| `bamboo.glb` | 12.66 MiB | 7 nodes, 3 meshes/primitives, 3 materials, 3 images | Largest audited runtime vegetation GLB; candidate for texture/geometry optimization and LOD review. |
| `bilberry-bush.glb` | 508.5 KiB | 1 node/mesh/primitive, 1 material, 2 images | Uses `EXT_meshopt_compression` and `KHR_texture_basisu`; runtime loader config enables Meshopt/KTX2 and `apps/web/public/basis/` contains the Basis transcoder JS/WASM. |
| `hero_bodhi_tree.glb` | 1017.6 KiB | 255 nodes, 76 meshes/primitives, 4 materials, 4 images | Runtime path calls static-scene material batching; verify draw calls after merge in browser profiling. |
| `lotus_ecosystem.glb` | 1.75 MiB | 322 nodes, 322 meshes/primitives, 5 materials, 5 images | Runtime path calls static-scene material batching; verify merge output and pond appearance in browser. |
| `fizz_sea.glb` | 405.1 KiB | 42 nodes, 2 meshes, 2 materials | Node names include `Preview` and `WalkerObject`; it is not an identified sea-animal asset and is correctly disabled in the region manifest. |

The `tree_robinia.glb` path is only a 134-byte Git LFS pointer in this branch, not the 210 MB payload. It must remain disabled until a real optimized GLB is committed and verified.

The character GLB contains the expected eight animation clip names and a skin in its metadata. This confirms clip presence only; it does not prove retargeting, foot contact, deformation quality, or that each clip is selected correctly by gameplay.

The bilberry compression extensions have matching runtime support configured in `gltfCache.ts`: GLTF loading enables Meshopt decoding, KTX2 is registered against the active renderer, and the Basis transcoder files are present under `public/basis`. This is a configuration/payload compatibility check, not a browser decode acceptance.

## Expanded acceptance status

- Static GLB v2 container and JSON metadata: **PASS** for the 17 directly inspected runtime GLBs (7 buildings + character + 4 props + 4 vegetation assets + Fizz candidate).
- Character animation/skin metadata: **PASS — presence only; animation quality and runtime state mapping remain NOT ACCEPTED**.
- Bilberry Meshopt/KTX2 support files/configuration: **PASS — browser decode still requires runtime QA**.
- Fizz identity: **REJECTED as a sea-animal candidate; remains disabled**.
- Robinia payload: **BLOCKED — Git LFS pointer only**.
- Bamboo payload size: **OPTIMIZATION CANDIDATE — 12.66 MiB, no target-device performance claim**.
- Bodhi/lotus static batching: **IMPLEMENTED in source; resulting draw-call and visual quality remain NOT ACCEPTED**.
