"""Generate first-pass Vietnamese temple interaction props and an NPC activity-rig blockout for Buddhist World.

Run from repository root:
  blender -b blender/projects/temple_complex.blend --python blender/scripts/generate_interaction_assets.py
  blender -b blender/projects/temple_complex.blend --python blender/scripts/asset_validation.py
  blender -b blender/projects/temple_complex.blend --python blender/scripts/batch_export.py -- --out blender/exports/models

This is a procedural art pass, not a substitute for final sculpted/retopologized assets,
final sculpt/retopology, production skinning, facial rigging, PBR texture baking, or in-game visual QA.
"""
import bpy
import bmesh
import math
import os

def get_collection(name):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    return col

def move_to_collection(obj, col):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    col.objects.link(obj)

def material(name, color, roughness=0.7, metallic=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat

WOOD = material("mat_temple_wood_dark", (0.19, 0.085, 0.035), 0.62)
WOOD_LACQUER = material("mat_temple_wood_lacquer", (0.31, 0.12, 0.045), 0.34)
BRONZE = material("mat_temple_bronze", (0.34, 0.22, 0.085), 0.28, 0.78)
BRONZE_LIGHT = material("mat_temple_bronze_highlight", (0.62, 0.43, 0.17), 0.24, 0.72)
STONE = material("mat_temple_stone", (0.34, 0.34, 0.31), 0.88)
STONE_LIGHT = material("mat_temple_stone_light", (0.53, 0.51, 0.45), 0.82)
GOLD = material("mat_temple_gold", (0.68, 0.47, 0.16), 0.3, 0.58)
ROBE = material("mat_npc_saffron_robe", (0.42, 0.19, 0.055), 0.86)
ROBE_TRIM = material("mat_npc_robe_trim", (0.67, 0.38, 0.13), 0.72)
MALA = material("mat_npc_prayer_beads", (0.16, 0.07, 0.025), 0.48)
SKIN = material("mat_npc_warm_skin", (0.53, 0.34, 0.23), 0.9)
DARK = material("mat_dark_detail", (0.075, 0.06, 0.045), 0.78)

def finish(obj, name, mat, col, bevel=0.0, smooth=False):
    obj.name = name
    move_to_collection(obj, col)
    if mat:
        obj.data.materials.append(mat)
    if obj.type == "MESH":
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        if bevel > 0:
            mod = obj.modifiers.new("soft_edges", "BEVEL")
            mod.width = bevel
            mod.segments = 2
            bpy.ops.object.modifier_apply(modifier=mod.name)
        for poly in obj.data.polygons:
            poly.use_smooth = smooth and len(poly.vertices) <= 4
        if not obj.data.uv_layers:
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(island_margin=0.02)
            bpy.ops.object.mode_set(mode="OBJECT")
    return obj

def game_to_blender(position):
    """Game coordinates are Y-up; Blender scene coordinates are Z-up."""
    x, y, z = position
    return (x, -z, y)

def game_scale_to_blender(scale):
    x, y, z = scale
    return (x, z, y)

def cube(name, loc, scale, mat, col, bevel=0.025):
    bpy.ops.mesh.primitive_cube_add(size=1, location=game_to_blender(loc))
    obj = bpy.context.object
    obj.dimensions = game_scale_to_blender(scale)
    return finish(obj, name, mat, col, bevel)

def cylinder(name, loc, radius, depth, mat, col, vertices=32, bevel=0.018):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=game_to_blender(loc))
    return finish(bpy.context.object, name, mat, col, bevel, smooth=True)

def sphere(name, loc, scale, mat, col, segments=24, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=game_to_blender(loc))
    obj = bpy.context.object
    obj.scale = game_scale_to_blender(scale)
    return finish(obj, name, mat, col, smooth=True)

def profile_mesh(name, center_x, center_z, profile, mat, col, segments=32):
    """Build a smooth closed garment form from Y-up radius rings in game space."""
    vertices = []
    faces = []
    for height, radius_x, radius_z in profile:
        for index in range(segments):
            angle = math.tau * index / segments
            vertices.append(game_to_blender((center_x + math.cos(angle) * radius_x,
                                             height,
                                             center_z + math.sin(angle) * radius_z)))
    for ring in range(len(profile) - 1):
        for index in range(segments):
            a = ring * segments + index
            b = ring * segments + (index + 1) % segments
            faces.append((a, a + segments, b + segments, b))
    faces.append(tuple(reversed(range(segments))))
    faces.append(tuple((len(profile) - 1) * segments + index for index in range(segments)))
    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    mesh.materials.append(mat)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj

def garment_panel(name, points, mat, col):
    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata([game_to_blender(point) for point in points], [], [(0, 1, 2, 3)])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    mesh.materials.append(mat)
    solidify = obj.modifiers.new("cloth_panel_thickness", "SOLIDIFY")
    solidify.thickness = 0.025
    bevel = obj.modifiers.new("cloth_edge_softness", "BEVEL")
    bevel.width = 0.015
    bevel.segments = 2
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=solidify.name)
    bpy.ops.object.modifier_apply(modifier=bevel.name)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj

def torus(name, loc, major, minor, mat, col):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=32, minor_segments=10, location=game_to_blender(loc))
    return finish(bpy.context.object, name, mat, col, smooth=True)

def new_export(name):
    return get_collection("EXPORT_" + name)

# Bell: bronze body, raised lip, suspension ring and timber stand.
col = new_export("bell_main")
x, y, z = 5.0, 0.0, -19.0
cube("prop_bell_stand_base", (x, 0.18, z), (2.0, 0.36, 1.7), STONE, col, 0.08)
for dx in (-0.72, 0.72):
    cube("prop_bell_stand_post", (x + dx, 1.8, z), (0.18, 3.2, 0.18), WOOD, col, 0.035)
cube("prop_bell_stand_beam", (x, 3.38, z), (1.9, 0.2, 0.25), WOOD_LACQUER, col, 0.04)
torus("prop_bell_hanger", (x, 3.0, z), 0.22, 0.055, BRONZE_LIGHT, col)
cylinder("prop_bell_body", (x, 2.15, z), 0.68, 1.15, BRONZE, col, 48, 0.035)
torus("prop_bell_rim", (x, 1.58, z), 0.67, 0.075, BRONZE_LIGHT, col)
torus("prop_bell_neck_ring", (x, 2.72, z), 0.38, 0.045, BRONZE_LIGHT, col)
cylinder("prop_bell_clapper", (x, 1.2, z), 0.07, 0.7, DARK, col, 12, 0.01)
sphere("prop_bell_clapper_tip", (x, 0.83, z), (0.14, 0.14, 0.14), BRONZE_LIGHT, col)

# Incense burner: stone pedestal and bronze bowl with handles and incense sticks.
col = new_export("incense_burner")
x, y, z = 0.0, 0.0, -24.0
cube("prop_incense_pedestal_foot", (x, 0.16, z), (1.35, 0.32, 1.15), STONE, col, 0.07)
cylinder("prop_incense_pedestal_shaft", (x, 0.68, z), 0.34, 0.78, STONE_LIGHT, col, 24, 0.04)
cylinder("prop_incense_bowl", (x, 1.18, z), 0.66, 0.55, BRONZE, col, 40, 0.04)
torus("prop_incense_bowl_rim", (x, 1.48, z), 0.61, 0.065, BRONZE_LIGHT, col)
for side in (-1, 1):
    torus("prop_incense_handle_" + ("left" if side < 0 else "right"), (x + side * 0.72, 1.35, z), 0.18, 0.045, BRONZE_LIGHT, col)
for i, (dx, dz) in enumerate(((-0.16, 0.02), (0.12, 0.08), (0.02, -0.16))):
    stick = cylinder("prop_incense_stick_" + str(i+1), (x + dx, 1.92, z + dz), 0.018, 0.88, WOOD, col, 8, 0.003)
    stick.rotation_euler[1] = (i - 1) * 0.08

# Buddha statue: seated silhouette on a stepped stone lotus plinth.
col = new_export("buddha_statue")
x, y, z = 0.0, 0.0, -29.0
cube("prop_buddha_pedestal_lower", (x, 0.22, z), (2.5, 0.44, 1.9), STONE, col, 0.08)
cube("prop_buddha_pedestal_upper", (x, 0.52, z), (2.1, 0.2, 1.55), STONE_LIGHT, col, 0.06)
sphere("prop_buddha_lotus_seat", (x, 0.82, z), (1.0, 0.34, 0.72), GOLD, col)
sphere("prop_buddha_body", (x, 1.55, z), (0.72, 0.82, 0.52), GOLD, col)
sphere("prop_buddha_head", (x, 2.42, z), (0.39, 0.48, 0.38), GOLD, col)
sphere("prop_buddha_ushnisha", (x, 2.84, z), (0.14, 0.18, 0.14), GOLD, col)
for side in (-1, 1):
    arm = sphere("prop_buddha_arm_" + ("left" if side < 0 else "right"), (x + side * 0.58, 1.35, z + 0.02), (0.22, 0.52, 0.25), GOLD, col)
    arm.rotation_euler[0] = side * -0.45
sphere("prop_buddha_hands", (x, 1.02, z + 0.32), (0.35, 0.13, 0.24), GOLD, col)
cube("prop_buddha_robe_fold", (x, 1.25, z - 0.08), (1.25, 0.16, 0.68), BRONZE_LIGHT, col, 0.05)

# Main altar: lacquered timber table, carved apron and four legs.
col = new_export("altar_main")
x, y, z = 3.0, 0.0, -26.5
cube("prop_altar_top", (x, 1.05, z), (2.3, 0.2, 1.05), WOOD_LACQUER, col, 0.055)
cube("prop_altar_apron", (x, 0.82, z), (1.9, 0.25, 0.8), WOOD, col, 0.04)
for dx in (-0.92, 0.92):
    for dz in (-0.34, 0.34):
        cube("prop_altar_leg_" + str(1 + (dx > 0) + 2 * (dz > 0)), (x + dx, 0.43, z + dz), (0.16, 0.78, 0.16), WOOD_LACQUER, col, 0.025)
cube("prop_altar_front_panel", (x, 0.8, z + 0.43), (0.95, 0.16, 0.035), GOLD, col, 0.015)
for dx in (-0.62, 0.62):
    cylinder("prop_altar_candle_" + ("left" if dx < 0 else "right"), (x + dx, 1.32, z), 0.075, 0.42, STONE_LIGHT, col, 16, 0.012)
    sphere("prop_altar_flame_" + ("left" if dx < 0 else "right"), (x + dx, 1.57, z), (0.055, 0.12, 0.055), GOLD, col, 12, 8)

# Playable novice monk: articulated procedural base with movement and ritual clips.
col = new_export("char_main_monk")
x, y, z = 8.0, 0.0, -17.0
profile_mesh("char_monk_robe_body", x, z,
             ((0.10, 0.34, 0.24), (0.18, 0.39, 0.27), (0.48, 0.36, 0.24),
              (0.78, 0.30, 0.20), (1.06, 0.32, 0.21), (1.30, 0.40, 0.25),
              (1.43, 0.34, 0.22)), ROBE, col)
garment_panel("char_monk_robe_sash",
              ((x - 0.28, 1.40, z + 0.14), (x - 0.12, 1.42, z + 0.23),
               (x + 0.27, 0.38, z + 0.25), (x + 0.12, 0.36, z + 0.20)),
              WOOD_LACQUER, col)
sphere("char_monk_neck", (x, 1.47, z), (0.13, 0.16, 0.13), SKIN, col, 20, 14)
sphere("char_monk_head", (x, 1.70, z), (0.22, 0.26, 0.21), SKIN, col, 32, 20)
sphere("char_monk_ear_left", (x - 0.215, 1.71, z), (0.045, 0.075, 0.05), SKIN, col, 16, 10)
sphere("char_monk_ear_right", (x + 0.215, 1.71, z), (0.045, 0.075, 0.05), SKIN, col, 16, 10)
sphere("char_monk_nose", (x, 1.68, z + 0.205), (0.035, 0.065, 0.045), SKIN, col, 16, 10)
sphere("char_monk_brow_left", (x - 0.075, 1.765, z + 0.185), (0.052, 0.012, 0.012), DARK, col, 16, 8)
sphere("char_monk_brow_right", (x + 0.075, 1.765, z + 0.185), (0.052, 0.012, 0.012), DARK, col, 16, 8)
sphere("char_monk_eye_left", (x - 0.075, 1.725, z + 0.195), (0.014, 0.014, 0.012), DARK, col, 12, 8)
sphere("char_monk_eye_right", (x + 0.075, 1.725, z + 0.195), (0.014, 0.014, 0.012), DARK, col, 12, 8)
sphere("char_monk_mouth", (x, 1.635, z + 0.196), (0.030, 0.008, 0.010), DARK, col, 12, 8)
# A modest bead strand and stitched robe edging provide readable close-range
# character detail without adding unsupported symbols or written iconography.
for bead_index in range(13):
    t = bead_index / 12
    bead_x = x - 0.17 + t*0.34
    bead_y = 1.25 - 0.15*math.sin(math.pi*t)
    sphere("char_monk_mala_bead_%02d" % bead_index,
           (bead_x, bead_y, z + 0.23), (0.018, 0.018, 0.018), MALA, col, 12, 8)
for fold_index, fold_x in enumerate((-0.19, -0.10, 0.10, 0.19)):
    garment_panel("char_monk_robe_fold_%02d" % fold_index,
                  ((x+fold_x*0.78, 0.22, z+0.225),
                   (x+fold_x*1.08, 0.20, z+0.205),
                   (x+fold_x*0.70, 0.98, z+0.205),
                   (x+fold_x*0.42, 1.00, z+0.225)), ROBE_TRIM, col)
for side in (-1, 1):
    sleeve = sphere("char_monk_arm_" + ("left" if side < 0 else "right"),
                    (x + side * 0.33, 0.97, z + 0.015), (0.135, 0.36, 0.145), ROBE, col)
    sleeve.rotation_euler[1] = math.atan2(side * 0.15, -0.49)
    sphere("char_monk_hand_" + ("left" if side < 0 else "right"),
           (x + side * 0.43, 0.58, z + 0.12), (0.085, 0.12, 0.075), SKIN, col, 16, 10)
    for finger_index in range(4):
        sphere("char_monk_hand_" + ("left" if side < 0 else "right") + "_finger_%02d" % finger_index,
               (x+side*0.43+(finger_index-1.5)*0.035, 0.49, z+0.16),
               (0.022, 0.075, 0.024), SKIN, col, 12, 8)
    sphere("char_monk_hand_" + ("left" if side < 0 else "right") + "_thumb",
           (x+side*0.36, 0.55, z+0.16), (0.027,0.060,0.028), SKIN, col, 12, 8)
    sphere("char_monk_leg_" + ("left" if side < 0 else "right"),
           (x + side * 0.14, 0.15, z - 0.005), (0.115, 0.19, 0.12), DARK, col)
    sphere("char_monk_sandal_" + ("left" if side < 0 else "right"),
           (x + side * 0.14, 0.055, z + 0.055), (0.13, 0.055, 0.22), WOOD, col, 16, 10)
    cube("char_monk_sandal_" + ("left" if side < 0 else "right") + "_strap",
         (x+side*0.14,0.105,z+0.16),(0.22,0.035,0.045),WOOD_LACQUER,col,0.012)


def rig_monk(collection, game_origin):
    """Build a lightweight rigid-part armature with six independently named activity clips."""
    arm_data = bpy.data.armatures.new("rigdata_main_monk")
    armature = bpy.data.objects.new("rig_main_monk", arm_data)
    collection.objects.link(armature)
    armature.location = game_to_blender(game_origin)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = armature
    armature.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")

    root = arm_data.edit_bones.new("root")
    root.head, root.tail = (0, 0, 0.0), (0, 0, 0.5)
    body = arm_data.edit_bones.new("body")
    body.head, body.tail, body.parent = (0, 0, 0.45), (0, 0, 1.35), root
    head = arm_data.edit_bones.new("head")
    head.head, head.tail, head.parent = (0, 0, 1.3), (0, 0, 2.0), body
    left = arm_data.edit_bones.new("arm.L")
    left.head, left.tail, left.parent = (-0.2, 0, 1.2), (-0.48, 0, 0.8), body
    right = arm_data.edit_bones.new("arm.R")
    right.head, right.tail, right.parent = (0.2, 0, 1.2), (0.48, 0, 0.8), body
    leg_left = arm_data.edit_bones.new("leg.L")
    leg_left.head, leg_left.tail, leg_left.parent = (-0.13, 0, 0.55), (-0.13, 0, 0.08), root
    leg_right = arm_data.edit_bones.new("leg.R")
    leg_right.head, leg_right.tail, leg_right.parent = (0.13, 0, 0.55), (0.13, 0, 0.08), root
    bpy.ops.object.mode_set(mode="OBJECT")
    armature.select_set(False)

    for obj in list(collection.objects):
        if obj.type != "MESH":
            continue
        if obj.name.startswith(("char_monk_head", "char_monk_neck", "char_monk_ear", "char_monk_eye",
                                "char_monk_brow", "char_monk_nose", "char_monk_mouth")):
            bone_name = "head"
        elif obj.name.startswith(("char_monk_arm_left", "char_monk_hand_left")):
            bone_name = "arm.L"
        elif obj.name.startswith(("char_monk_arm_right", "char_monk_hand_right")):
            bone_name = "arm.R"
        elif obj.name.startswith("char_monk_leg_left"):
            bone_name = "leg.L"
        elif obj.name.startswith("char_monk_leg_right"):
            bone_name = "leg.R"
        elif obj.name.startswith("char_monk_sandal_left"):
            bone_name = "leg.L"
        elif obj.name.startswith("char_monk_sandal_right"):
            bone_name = "leg.R"
        elif obj.name.startswith("char_monk_robe_lower"):
            bone_name = "root"
        else:
            bone_name = "body"
        group = obj.vertex_groups.new(name=bone_name)
        group.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        modifier = obj.modifiers.new("npc_rig_deform", "ARMATURE")
        modifier.object = armature

    bpy.context.scene.render.fps = 30
    armature.animation_data_create()

    # Each action is exported as a named NLA strip so GLB contains independently
    # selectable AnimationMixer clips instead of one idle-only timeline.
    action_definitions = {
        "idle": [
            (1, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
            (30, 0.025, 0.035, 0.025, -0.025, 0.00, 0.00),
            (60, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
            (90, -0.015, -0.025, -0.02, 0.02, 0.00, 0.00),
            (120, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
        ],
        "walk": [
            (1, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
            (17, 0.025, 0.00, 0.55, -0.55, -0.42, 0.42),
            (33, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
            (49, 0.025, 0.00, -0.55, 0.55, 0.42, -0.42),
            (65, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
        ],
        "run": [
            (1, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
            (9, 0.08, -0.04, 0.88, -0.88, -0.72, 0.72),
            (17, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
            (25, 0.08, 0.04, -0.88, 0.88, 0.72, -0.72),
            (33, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
        ],
        "jump": [
            (1, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00),
            (8, 0.24, -0.12, -0.28, -0.28, -0.42, -0.42),
            (16, 0.0, 0.08, 0.08, 0.08, 0.52, 0.52),
            (24, -0.04, 0.0, 0.0, 0.0, -0.12, -0.12),
            (30, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0),
        ],
        "talk": [
            (1, 0.00, 0.00, 0.00, -0.20, 0.00, 0.00),
            (24, 0.00, -0.08, 0.00, -0.52, 0.00, 0.00),
            (48, 0.00, 0.04, 0.00, -0.12, 0.00, 0.00),
            (72, 0.00, 0.00, 0.00, -0.20, 0.00, 0.00),
        ],
        "pray": [
            (1, 0.00, 0.10, -0.72, -0.72, 0.00, 0.00),
            (30, 0.012, 0.13, -0.78, -0.78, 0.00, 0.00),
            (60, 0.00, 0.10, -0.72, -0.72, 0.00, 0.00),
            (90, 0.012, 0.13, -0.78, -0.78, 0.00, 0.00),
            (120, 0.00, 0.10, -0.72, -0.72, 0.00, 0.00),
        ],
        "work": [
            (1, 0.00, 0.00, 0.00, -0.15, 0.00, 0.00),
            (20, 0.00, 0.05, 0.00, -0.75, 0.00, 0.00),
            (40, 0.00, 0.00, 0.00, -0.15, 0.00, 0.00),
            (60, 0.00, 0.05, 0.00, -0.75, 0.00, 0.00),
            (80, 0.00, 0.00, 0.00, -0.15, 0.00, 0.00),
        ],
        "rest": [
            (1, 0.00, 0.12, 0.00, 0.00, 0.00, 0.00),
            (30, 0.012, 0.14, 0.02, -0.02, 0.00, 0.00),
            (60, 0.00, 0.12, 0.00, 0.00, 0.00, 0.00),
            (90, 0.012, 0.14, -0.02, 0.02, 0.00, 0.00),
            (120, 0.00, 0.12, 0.00, 0.00, 0.00, 0.00),
        ],
    }
    for motion, frames in action_definitions.items():
        action = bpy.data.actions.new("main_monk_" + motion)
        armature.animation_data.action = action
        for frame, breath, head_x, left_arm_x, right_arm_x, left_leg_x, right_leg_x in frames:
            body_pose = armature.pose.bones["body"]
            body_pose.location = (0.0, 0.0, breath)
            body_pose.keyframe_insert(data_path="location", frame=frame, group="Body")
            head_pose = armature.pose.bones["head"]
            head_pose.rotation_mode = "XYZ"
            head_pose.rotation_euler.x = head_x
            head_pose.keyframe_insert(data_path="rotation_euler", frame=frame, group="Head")
            for bone_name, value in (("arm.L", left_arm_x), ("arm.R", right_arm_x),
                                     ("leg.L", left_leg_x), ("leg.R", right_leg_x)):
                pose = armature.pose.bones[bone_name]
                pose.rotation_mode = "XYZ"
                pose.rotation_euler.x = value
                pose.keyframe_insert(data_path="rotation_euler", frame=frame, group=bone_name)
        track = armature.animation_data.nla_tracks.new()
        track.name = "main_monk_" + motion
        strip = track.strips.new(track.name, 1, action)
        strip.action_frame_start = action.frame_range[0]
        strip.action_frame_end = action.frame_range[1]
        action["loop_hint"] = "Loop this clip in the game AnimationMixer"
    armature.animation_data.action = None
    armature["asset_role"] = "playable_main_monk_rig"
    armature["animations"] = "idle,walk,run,jump,talk,pray,work,rest"

    # Export the character around a local origin. The game places the GLB at
    # the authoritative NPC snapshot position; world-space authoring offsets
    # must not be baked into the child model transform.
    origin = game_to_blender(game_origin)
    for obj in collection.objects:
        obj.location.x -= origin[0]
        obj.location.y -= origin[1]
        obj.location.z -= origin[2]

    # glTF skin export requires the armature to own the skinned mesh hierarchy.
    # Preserve each mesh's world transform while parenting it under the rig.
    for obj in list(collection.objects):
        if obj.type == "MESH":
            world_matrix = obj.matrix_world.copy()
            obj.parent = armature
            obj.matrix_parent_inverse = armature.matrix_world.inverted()
            obj.matrix_world = world_matrix

    # The authoring skeleton is 2 m tall; apply a uniform character scale so
    # the exported standing height meets the project's 1.68–1.78 m target.
    armature.scale = (0.86, 0.86, 0.86)
    armature["nominal_height_m"] = 1.72

rig_monk(col, (x, 0.0, z))

print("Created EXPORT_bell_main, EXPORT_incense_burner, EXPORT_buddha_statue, EXPORT_altar_main, EXPORT_char_main_monk")
output_path = os.environ.get("BW_BLEND_OUTPUT", os.path.abspath("blender/projects/temple_interactions_generated.blend"))
os.makedirs(os.path.dirname(output_path), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=output_path)
print("Saved generated Blender scene:", output_path)
print("Next: run asset_validation.py, then batch_export.py. Inspect every GLB in Blender and the web runtime.")
