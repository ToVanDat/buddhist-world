"""Bake all hero and district architecture collections in one authoring scene.

Run from the Buddhist World project root:
  blender -b blender/projects/phase1_hero_architecture_v5.blend --python blender/scripts/bake_phase1_architecture.py -- --out-root blender/textures/phase1-review --blend-out blender/projects/phase1_hero_architecture_v5_textured.blend --resolution 1024
"""
import os
import runpy
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)
from _common import script_args

ARGS = script_args()


def value_after(flag, default=None):
    return ARGS[ARGS.index(flag) + 1] if flag in ARGS and ARGS.index(flag) + 1 < len(ARGS) else default


OUT_ROOT = os.path.abspath(value_after("--out-root", "blender/textures/phase1-review"))
BLEND_OUT_VALUE = value_after("--blend-out")
RESOLUTION = value_after("--resolution", "1024")
MARGIN = value_after("--margin", "12")
COLLECTION_FILTER = value_after("--collection")
COLLECTION_FILTERS = set(COLLECTION_FILTER.split(",")) if COLLECTION_FILTER else None

if not BLEND_OUT_VALUE:
    raise SystemExit("Required: --blend-out")
BLEND_OUT = os.path.abspath(BLEND_OUT_VALUE)

collections = [
    col.name for col in bpy.data.collections
    if col.name.startswith("EXPORT_")
    and not col.name.startswith(("EXPORT_char_", "EXPORT_npc_"))
    and (COLLECTION_FILTERS is None or col.name in COLLECTION_FILTERS)
]
if not collections:
    raise SystemExit("No architecture EXPORT_ collections matched the request.")

bpy.context.preferences.filepaths.save_version = 0
bake_script = os.path.join(SCRIPT_DIR, "bake_hero_pbr.py")
for collection_name in collections:
    asset_id = collection_name.replace("EXPORT_", "", 1)
    sys.argv = [
        bake_script, "--",
        "--collection", collection_name,
        "--out", os.path.join(OUT_ROOT, asset_id),
        "--blend-out", BLEND_OUT,
        "--resolution", RESOLUTION,
        "--margin", MARGIN,
        "--atlas-join",
    ]
    print("\n===== Atlas bake", collection_name, "=====")
    runpy.run_path(bake_script)

print("Baked %d architecture collections.\nSaved scene: %s" % (len(collections), BLEND_OUT))
