# Phase 1 model review package

This branch contains review-ready models for the main novice monk and seven temple buildings. Editable Blender sources, staged GLB exports, texture maps, and front-biased previews are included. All eight GLBs are registered in the runtime asset registry and bundled under the web app's public assets. The monk is the default visual for the local player, remote players, and guide NPC. Tam Quan and Main Hall load in the temple core; each of the five district buildings is distance-streamed in its own chunk. Registry state remains `TECHNICALLY_VALIDATED`, not production-accepted.

## Character

`char_main_monk.glb` is a stylized novice monk with a 1.72 m nominal standing height, robe seams and folds, a bead strand, face details, hands, and sandals. Its lightweight rigid-part armature includes `idle`, `walk`, `run`, `jump`, `talk`, `pray`, `work`, and `rest` clips. The GLB has 12,648 triangles, seven textured materials, 1K maps, and a 1.65 MB file size.

## Architecture

| Asset | GLB | Triangles | Size |
|---|---|---:|---:|
| Tam Quan | `hero_tam_quan.glb` | 62,768 | 5.13 MB |
| Main Hall | `hero_main_hall.glb` | 79,620 | 5.85 MB |
| Bell Pavilion | `district_bell_pavilion.glb` | 47,476 | 4.73 MB |
| Drum Pavilion | `district_drum_pavilion.glb` | 49,264 | 4.93 MB |
| Monk Quarters | `district_monk_quarters.glb` | 49,396 | 4.74 MB |
| Stone Pagoda | `district_stone_pagoda.glb` | 46,944 | 5.13 MB |
| Sutra Library | `district_sutra_library.glb` | 52,096 | 4.73 MB |

Each building has a separate Blender `EXPORT_*` collection, a 1K atlas bake with base color, metallic-roughness, tangent normal, and occlusion maps, and a local-origin GLB export. Building-specific details include a bell with hanger and clapper, a supported horizontal drum with hoops, residential shutters and veranda, lattice windows with visible sutra volumes, and a pagoda with three differentiated tiers and shrine niches. The pagoda roof uses fewer, larger tile islands to keep the small surfaces readable at 1K.

## Files and verification

- Editable architectural source: `blender/projects/phase1_hero_architecture_v5_textured.blend`
- Editable character source: `blender/projects/phase1_interaction_assets_v4_textured.blend`
- GLBs: `blender/exports/phase1-review/models/` and `blender/exports/phase1-review/characters/`
- PNG previews: `blender/reports/phase1-review/`
- Reproducible scripts: `blender/scripts/generate_hero_architecture.py`, `generate_interaction_assets.py`, `bake_hero_pbr.py`, `bake_phase1_architecture.py`, `merge_phase1_architecture_patch.py`, `batch_export.py`, and `render_phase1_review.py`
- Blender 5.2.3 generated the sources, texture bakes, and GLBs.
- `pnpm validate:glb -- blender/exports/phase1-review/models --strict-pbr --budget architecture`: 7/7 passed.
- `pnpm validate:glb -- blender/exports/phase1-review/characters/char_main_monk.glb --character --strict-pbr --budget character`: 1/1 passed, including the required skeleton and motion clips.

## Production acceptance still required

The models are procedural authored meshes, not final sculpted/retopologized assets. The monk uses rigid-part skinning and needs an animation and deformation review in the game. Vietnamese Buddhist architectural details, robe construction, and iconography still need review by a culturally knowledgeable reviewer. Tam Quan and Main Hall keep their established blockout colliders while the registered GLBs provide the visible architecture; lightweight physics proxies are used for the district buildings. The manifest still references a navmesh that has not been authored, so map routing and NPC obstacle avoidance are not available. Target-device visual and performance acceptance remain pending.
