"""Replace named EXPORT_ collections in the open final scene from a patch .blend.

Usage:
  blender -b blender/projects/phase1_hero_architecture_v5_textured.blend --python blender/scripts/merge_phase1_architecture_patch.py -- --patch blender/projects/phase1_hero_architecture_v6_patch.blend --collections EXPORT_district_drum_pavilion,EXPORT_district_stone_pagoda,EXPORT_district_sutra_library --save
"""
import bpy
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)
from _common import script_args

ARGS = script_args()


def value_after(flag, default=None):
    return ARGS[ARGS.index(flag) + 1] if flag in ARGS and ARGS.index(flag) + 1 < len(ARGS) else default


PATCH = value_after("--patch")
COLLECTIONS_VALUE = value_after("--collections")
if not PATCH or not COLLECTIONS_VALUE:
    raise SystemExit("Required: --patch <file.blend> --collections <comma-separated collection names>")

PATCH = os.path.abspath(PATCH)
NAMES = [name.strip() for name in COLLECTIONS_VALUE.split(",") if name.strip()]
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0

for name in NAMES:
    old = bpy.data.collections.get(name)
    if old is None:
        continue
    for obj in list(old.all_objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(old, do_unlink=True)

with bpy.data.libraries.load(PATCH, link=False) as (data_from, data_to):
    missing = [name for name in NAMES if name not in data_from.collections]
    if missing:
        raise SystemExit("Patch blend is missing collections: " + ", ".join(missing))
    data_to.collections = NAMES

for collection in data_to.collections:
    if collection is not None:
        scene.collection.children.link(collection)
        print("Merged collection:", collection.name, "objects:", len(collection.all_objects))

if "--save" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
    print("Saved updated authoring scene:", bpy.data.filepath)
