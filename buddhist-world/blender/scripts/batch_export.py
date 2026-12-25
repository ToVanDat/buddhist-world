"""Export visual and collision collections to separate GLBs (glTF Y-up).

Collection conventions:
  EXPORT_<asset_id>       visual geometry
  COLLISION_<region_id>   simplified collision geometry only
"""
import bpy
import os
import sys
import tempfile
from mathutils import Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import script_args

args = script_args()
out = args[args.index("--out") + 1] if "--out" in args else "exports"
collection_filter = (
    args[args.index("--collection") + 1]
    if "--collection" in args and args.index("--collection") + 1 < len(args)
    else None
)
local_origin = "--local-origin" in args
temporary_dir = (
    args[args.index("--temporary-dir") + 1]
    if "--temporary-dir" in args and args.index("--temporary-dir") + 1 < len(args)
    else None
)
visual_out = os.path.join(out, "models")
collision_out = os.path.join(out, "collision")
character_out = os.path.join(out, "characters")
os.makedirs(visual_out, exist_ok=True)
os.makedirs(collision_out, exist_ok=True)
os.makedirs(character_out, exist_ok=True)

if temporary_dir:
    # The glTF exporter encodes generated textures through a TemporaryDirectory.
    # In sandboxed Windows sessions cleanup of random paths may be blocked; a
    # caller-supplied fixed work directory keeps the export deterministic.
    temporary_dir = os.path.abspath(temporary_dir)
    os.makedirs(temporary_dir, exist_ok=True)

    class FixedTemporaryDirectory:
        def __init__(self, *args, **kwargs):
            self.name = temporary_dir

        def __enter__(self):
            return self.name

        def __exit__(self, exc_type, exc_value, traceback):
            return False

    tempfile.TemporaryDirectory = FixedTemporaryDirectory


def export_collection(collection, path, include_animation):
    objects = list(collection.all_objects)
    if not objects:
        raise SystemExit("Refusing to silently skip empty export collection: " + collection.name)

    unsupported = [
        obj.name for obj in objects
        if obj.type not in (("MESH", "ARMATURE") if include_animation else ("MESH",))
    ]
    if unsupported:
        raise SystemExit(
            "Unsupported object types in " + collection.name + ": "
            + ", ".join(unsupported)
            + ". Convert curves/surfaces to meshes before GLB export."
        )

    meshes = [obj for obj in objects if obj.type == "MESH"]
    if not meshes:
        raise SystemExit("Export collection has no mesh geometry: " + collection.name)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)

    original_world_matrices = {}
    anchor = collection.get("anchor_game_xyz") if local_origin else None
    if anchor and len(anchor) >= 3:
        # Authoring scenes keep separate buildings spaced around their planned
        # landmarks. Export each as a portable model around its own local origin.
        offset = Matrix.Translation((float(anchor[0]), -float(anchor[2]), 0.0))
        object_set = set(objects)
        roots = [obj for obj in objects if obj.parent not in object_set]
        for obj in roots:
            original_world_matrices[obj.name] = obj.matrix_world.copy()
            obj.matrix_world = offset.inverted() @ obj.matrix_world
    try:
        result = bpy.ops.export_scene.gltf(
            filepath=path,
            export_format="GLB",
            use_selection=True,
            export_apply=True,
            export_yup=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_animations=include_animation,
            export_skins=include_animation,
            export_morph=include_animation,
            export_nla_strips=include_animation,
        )
    finally:
        for obj in objects:
            if obj.name in original_world_matrices:
                obj.matrix_world = original_world_matrices[obj.name]
    if "FINISHED" not in result or not os.path.isfile(path) or os.path.getsize(path) == 0:
        raise SystemExit("GLB export did not produce a non-empty file: " + path)
    print("exported", path, "bytes=", os.path.getsize(path))


if collection_filter:
    selected_collection = bpy.data.collections.get(collection_filter)
    if selected_collection is None or not selected_collection.name.startswith(("EXPORT_", "COLLISION_")):
        raise SystemExit(
            "Requested export collection not found (expected EXPORT_ or COLLISION_): "
            + collection_filter
        )
    export_collections = [selected_collection]
else:
    # Include both collection roles; collision collections must not be silently skipped.
    export_collections = [
        collection
        for collection in bpy.data.collections
        if collection.name.startswith(("EXPORT_", "COLLISION_"))
    ]

for collection in export_collections:
    if collection.name.startswith("EXPORT_"):
        asset_id = collection.name[len("EXPORT_"):]
        destination = (
            character_out
            if asset_id.startswith(("npc_", "char_"))
            else visual_out
        )
        is_character = asset_id.startswith(("npc_", "char_"))
        export_collection(
            collection,
            os.path.join(destination, asset_id + ".glb"),
            is_character,
        )
    elif collection.name.startswith("COLLISION_"):
        region_id = collection.name[len("COLLISION_"):]
        export_collection(
            collection,
            os.path.join(collision_out, region_id + "_collision.glb"),
            False,
        )
