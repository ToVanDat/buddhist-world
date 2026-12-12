"""Export the authored phase-one interaction props around their game anchors.

Run from the repository root:
  blender -b blender/projects/phase1_interaction_assets_v4_textured.blend \
    --python blender/scripts/export_phase1_interaction_props.py -- \
    --out blender/exports/phase1-review/interaction-props

The source scene remains unsaved and unchanged. Exported props use local origin
at the ground contact point so the runtime can place them at shared interaction
anchors without duplicating the source-scene coordinates.
"""
import bpy
import os
import sys
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import script_args

args = script_args()
output = args[args.index("--out") + 1] if "--out" in args else "blender/exports/phase1-review/interaction-props"
output = os.path.abspath(output)
os.makedirs(output, exist_ok=True)

# Blender Z-up scene coordinates corresponding to game-space interaction anchors.
ASSETS = {
    "bell_main": ("EXPORT_bell_main", (5.0, 19.0, 0.0)),
    "buddha_statue": ("EXPORT_buddha_statue", (0.0, 29.0, 0.0)),
    "incense_burner": ("EXPORT_incense_burner", (0.0, 24.0, 0.0)),
    "altar_main": ("EXPORT_altar_main", (3.0, 26.5, 0.0)),
}

for asset_id, (collection_name, anchor) in ASSETS.items():
    collection = bpy.data.collections.get(collection_name)
    if collection is None:
        raise SystemExit("Missing source collection: " + collection_name)
    objects = list(collection.all_objects)
    meshes = [obj for obj in objects if obj.type == "MESH"]
    if not meshes or len(meshes) != len(objects):
        raise SystemExit("Expected a non-empty mesh-only collection: " + collection_name)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)

    offset = Matrix.Translation(tuple(-value for value in anchor))
    original_world_matrices = {obj.name: obj.matrix_world.copy() for obj in objects}
    try:
        for obj in objects:
            obj.matrix_world = offset @ obj.matrix_world
        destination = os.path.join(output, asset_id + ".glb")
        result = bpy.ops.export_scene.gltf(
            filepath=destination,
            export_format="GLB",
            use_selection=True,
            export_apply=True,
            export_yup=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_animations=False,
            export_skins=False,
            export_morph=False,
        )
    finally:
        for obj in objects:
            obj.matrix_world = original_world_matrices[obj.name]

    if "FINISHED" not in result or not os.path.isfile(destination) or os.path.getsize(destination) == 0:
        raise SystemExit("GLB export did not produce a non-empty file: " + destination)
    print("exported", destination, "bytes=", os.path.getsize(destination), "source_triangles=", sum(len(obj.data.polygons) for obj in meshes))
