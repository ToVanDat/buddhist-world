"""Render review thumbnails from the hero vegetation source scene."""
import bpy
import os
import sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import script_args

args = script_args()
output = os.path.abspath(
    args[args.index("--out") + 1] if "--out" in args
    else "blender/reports/phase1-review/vegetation"
)
os.makedirs(output, exist_ok=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.render.resolution_x = 640
scene.render.resolution_y = 640
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
scene.view_settings.view_transform = "AgX"
scene.render.resolution_percentage = 100
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "MATERIAL"
scene.display.shading.show_shadows = True
scene.display.shading.show_cavity = True
scene.display.shading.cavity_type = "WORLD"
scene.display.shading.background_type = "WORLD"

world = scene.world or bpy.data.worlds.new("BW_vegetation_preview_world")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.045, 0.065, 0.085, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55

# Hide the factory startup objects; the source collections are rendered one at a time.
for obj in scene.objects:
    obj.hide_render = True

def area_light(name, location, energy, size):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    return obj

camera_data = bpy.data.cameras.new("BW_vegetation_preview_camera")
camera = bpy.data.objects.new("BW_vegetation_preview_camera", camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera_data.lens = 50
key = area_light("BW_vegetation_preview_key", (12, -16, 20), 2400, 13)
fill = area_light("BW_vegetation_preview_fill", (-12, -3, 12), 1400, 11)
rim = area_light("BW_vegetation_preview_rim", (0, 13, 17), 1800, 10)
for light in (key, fill, rim):
    light.hide_render = False

def create_ground(name, location, size, color, roughness):
    bpy.ops.mesh.primitive_plane_add(size=size, location=location)
    obj = bpy.context.object
    obj.name = name
    material = bpy.data.materials.new(name + "_material")
    material.diffuse_color = (*color, 1)
    material.use_nodes = True
    material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*color, 1)
    material.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = roughness
    obj.data.materials.append(material)
    obj.hide_render = False
    return obj

def render_collection(name, target_point, direction, ground):
    collection = bpy.data.collections.get(name)
    if collection is None:
        raise SystemExit("Missing review collection: " + name)
    for obj in collection.all_objects:
        obj.hide_render = False
    for obj in collection.all_objects:
        obj.hide_set(False)
    ground.hide_render = False
    points = [
        obj.matrix_world @ Vector(corner)
        for obj in collection.all_objects if obj.type == "MESH"
        for corner in obj.bound_box
    ]
    if not points:
        raise SystemExit("Review collection has no mesh bounds: " + name)
    minimum = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    maximum = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    center = (minimum + maximum) * 0.5
    span = max(maximum.x - minimum.x, maximum.y - minimum.y, maximum.z - minimum.z)
    target = Vector(target_point) if target_point else center
    view_direction = Vector(direction).normalized()
    camera.location = target + view_direction * max(span * 2.05, 12)
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera_data.dof.use_dof = False
    scene.render.filepath = os.path.join(output, name.replace("EXPORT_", "").lower() + ".png")
    bpy.ops.render.render(write_still=True)
    for obj in collection.all_objects:
        obj.hide_render = True
    ground.hide_render = True

bodhi_ground = create_ground("BW_Bodhi_preview_ground", (0, 0, -0.08), 48, (0.11, 0.14, 0.10), 0.98)
render_collection("EXPORT_hero_bodhi_tree", (0, 0, 5.2), (1.25, -1.8, 1.1), bodhi_ground)

lotus_water = create_ground("BW_lotus_preview_water", (-18, -4, 0.02), 20, (0.025, 0.095, 0.12), 0.22)
render_collection("EXPORT_lotus_ecosystem", (-18, -4, 0.6), (1.15, -1.6, 1.35), lotus_water)
print("Rendered Bodhi and lotus review thumbnails to", output)
