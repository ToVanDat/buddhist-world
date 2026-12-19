"""Render one clean, front-biased review image for each EXPORT_ collection.

Run against an authoring or baked .blend:
  blender -b scene.blend --python blender/scripts/render_phase1_review.py -- --out-dir blender/reports/phase1-review
"""
import bpy
import math
import os
import sys
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT_DIR = os.path.abspath(ARGS[ARGS.index("--out-dir") + 1]) if "--out-dir" in ARGS else os.path.abspath("blender/reports/phase1-review")
COLLECTION_FILTER = ARGS[ARGS.index("--collection") + 1] if "--collection" in ARGS else None
os.makedirs(OUT_DIR, exist_ok=True)

scene = bpy.context.scene
available_engines = bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in available_engines else "BLENDER_EEVEE"
scene.render.resolution_x = 1100
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
scene.view_settings.view_transform = "AgX"
scene.render.image_settings.color_mode = "RGBA"

world = scene.world or bpy.data.worlds.new("BW_review_world")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.28, 0.31, 0.36, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55

camera_data = bpy.data.cameras.new("BW_phase1_review_camera_data")
camera = bpy.data.objects.new("BW_phase1_review_camera", camera_data)
scene.collection.objects.link(camera)
camera_data.type = "ORTHO"
scene.camera = camera

key_data = bpy.data.lights.new("BW_phase1_review_key_data", type="AREA")
key = bpy.data.objects.new("BW_phase1_review_key", key_data)
scene.collection.objects.link(key)
key_data.energy = 5200
key_data.shape = "DISK"
key_data.size = 12

fill_data = bpy.data.lights.new("BW_phase1_review_fill_data", type="AREA")
fill = bpy.data.objects.new("BW_phase1_review_fill", fill_data)
scene.collection.objects.link(fill)
fill_data.energy = 2400
fill_data.shape = "DISK"
fill_data.size = 10

def point_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()

collections = [col for col in bpy.data.collections
               if col.name.startswith("EXPORT_")
               and (COLLECTION_FILTER is None or col.name == COLLECTION_FILTER)]
for collection in collections:
    meshes = [obj for obj in collection.all_objects if obj.type == "MESH"]
    if not meshes:
        continue
    depsgraph = bpy.context.evaluated_depsgraph_get()
    corners = []
    for obj in meshes:
        evaluated = obj.evaluated_get(depsgraph)
        corners.extend(evaluated.matrix_world @ Vector(corner) for corner in evaluated.bound_box)
    minimum = Vector(tuple(min(v[i] for v in corners) for i in range(3)))
    maximum = Vector(tuple(max(v[i] for v in corners) for i in range(3)))
    center = (minimum + maximum) * 0.5
    size = maximum - minimum
    radius = max(size.x, size.y, size.z, 1.0)
    light_scale = (radius / 13.0) ** 2

    # Game +Z is Blender -Y; keep that side toward the camera so doors and
    # architectural faces are visible in the review image.
    camera.location = center + Vector((radius*1.15, -radius*2.25, radius*1.05))
    camera_data.ortho_scale = radius * 1.85
    point_at(camera, center)
    key_data.energy = 5200 * light_scale
    key_data.size = max(0.65, radius * 0.85)
    key.location = center + Vector((radius*0.75, -radius*0.65, radius*1.65))
    point_at(key, center)
    fill_data.energy = 2400 * light_scale
    fill_data.size = max(0.55, radius * 0.70)
    fill.location = center + Vector((-radius*1.2, radius*0.35, radius*0.85))
    point_at(fill, center)

    hidden = []
    for obj in scene.objects:
        if obj in (camera, key, fill):
            continue
        should_hide = obj not in meshes
        if should_hide:
            hidden.append((obj, obj.hide_render))
            obj.hide_render = True

    scene.render.filepath = os.path.join(OUT_DIR, collection.name.replace("EXPORT_", "") + ".png")
    bpy.ops.render.render(write_still=True)
    print("Rendered review:", scene.render.filepath)
    for obj, old_state in hidden:
        obj.hide_render = old_state

print("Rendered %d phase-one asset previews to %s" % (len(collections), OUT_DIR))
