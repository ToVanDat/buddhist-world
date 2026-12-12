# Environmental world and atmosphere

Status: runtime scene integration on `feature/phase1-foundation-hardening`. This records implemented source behavior; it is not a claim of final authored-art or target-hardware acceptance.

| Requested feature | Existing foundation | Current runtime state |
|---|---|---|
| Hills and mountains | Distant mountain meshes and a waterfall retreat | Added a rolling upland terrain mesh and matching Rapier trimesh collider. The inner 72 m basin remains level around the temple route and fixed spawn anchors; outer slopes rise into the ridgeline. |
| Main character and central architecture | Procedural player/temple fallbacks | Bundled the novice monk and all seven temple-building GLBs. The monk is the default avatar; central architecture streams in the temple core and the five district buildings stream by proximity. Blockout collision remains active. |
| Trees and forest | 22 hand-placed procedural trees, grass and wind sway | Added a deterministic, quality-scaled instanced forest belt with broadleaf and pine silhouettes. Existing foreground trees and wind behavior remain active. |
| Clouds, sun and moon | `SkyAtmosphere` shader, celestial clock, directional sun and moon light | Already mounted through `LightingManager`; includes day, sunset and night sky, moving cloud noise, a sun disc, moon disc and stars. |
| Fog and mist | Scene fog, weather-driven fog particles, optional volumetric post-process | Added low-opacity haze along the upland ridges. Weather fog and waterfall mist continue to respond to their existing quality/weather controls. |
| Waterfall | Animated water sheet, impact foam, wet rocks and mist | Already rendered at the shared mountain-retreat anchor; it now follows the upland surface elevation. |
| Animals | None in the first-region runtime | Added small grazing muntjac and a looping songbird flock. Counts reduce on lower quality tiers. |
| VFX | Rain, fog, incense smoke, waterfall foam/mist, pond ripples and wading splashes | Added night fireflies and persistent atmospheric ridge haze, with quality-aware particle budgets. |

## Placement and runtime notes

- The courtyard, temple buildings, pond, path and spawn anchors remain at their existing coordinates. Terrain elevation is zero through the playable temple basin and rises only beyond it.
- Distant forest instances have no collision. Hand-placed foreground trees, existing rocks, ridges and the terrain surface keep their separate collision behavior.
- The mountain terrain, forest, wildlife and atmosphere are procedural components under `TempleRegion`. The region manifest retains `blockout: true` for terrain, gameplay anchors, fallback visuals and physics; all eight phase-one GLBs are runtime-registered as `TECHNICALLY_VALIDATED`, not production-accepted. District buildings load from individual proximity chunks. The navmesh now covers the existing 8 m courtyard grid and adds connected north-side approach polygons to the Monk Quarters and Sutra Library spawn points. Map route estimates are available only when both endpoints lie on the authored mesh; full terrain-wide coverage, collider clearance, and NPC path acceptance still need runtime review.
- Density follows the existing `ULTRA`, `HIGH`, `MEDIUM`, `LOW` and `MOBILE` quality settings. High-density volumetric fog and post-processing remain subject to the existing renderer profile.

## Remaining acceptance

Run browser visual QA at the temple approach, district buildings and mountain retreat, then inspect day, sunset, night and fog. Confirm asset loading/fallback behavior, avatar animation, wildlife silhouettes and scale, terrain contacts, navmesh-to-collider clearance at the district approaches, waterfall placement, blend order, frame time and physics stability on a physical GPU. Procedural geometry is a source-level visual upgrade; hero vegetation and wildlife still need artist-authored assets and visual review before production acceptance.
