"""Export the Bodhi tree and lotus ecosystem as origin-aligned visual GLBs.

Run from the repository root:
  blender -b blender/projects/phase1_review_hero_vegetation.blend \
    --python blender/scripts/export_hero_vegetation.py -- \
    --out apps/web/public/assets/vegetation

The source scene is left unchanged. The lotus GLB is centered at the authored
pond anchor so its placement remains explicit in the shared region manifest.
Neither asset contains collision or navigation geometry.
"""
import bpy
import os
import sys
from mathutils import Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import script_args

args = script_args()
output = os.path.abspath(
    args[args.index("--out") + 1] if "--out" in args
    else "apps/web/public/assets/vegetation"
)
os.makedirs(output, exist_ok=True)

# Blender-space anchors corresponding to Y-up game-space [x, y, z].
ASSETS = {
    "hero_bodhi_tree": ("EXPORT_hero_bodhi_tree", (0.0, 0.0, 0.0)),
    "lotus_ecosystem": ("EXPORT_lotus_ecosystem", (-18.0, -4.0, 0.10)),
}

for asset_id, (collection_name, anchor) in ASSETS.items():
    collection = bpy.data.collections.get(collection_name)
    if collection is None:
        raise SystemExit("Missing export collection: " + collection_name)
    objects = list(collection.all_objects)
    meshes = [obj for obj in objects if obj.type == "MESH"]
    if not meshes or len(meshes) != len(objects):
        raise SystemExit("Expected a non-empty mesh-only collection: " + collection_name)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)

    offset = Matrix.Translation(tuple(-value for value in anchor))
    original_world_matrices = {obj.name: obj.matrix_world.copy() for obj in objects}
    destination = os.path.join(output, asset_id + ".glb")
    try:
        for obj in objects:
            obj.matrix_world = offset @ obj.matrix_world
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
    triangles = sum(len(poly.vertices) - 2 for obj in meshes for poly in obj.data.polygons)
    print("exported", destination, "bytes=", os.path.getsize(destination), "triangles=", triangles)
