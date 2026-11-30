"""Generate Vietnamese Buddhist hero and district buildings.

Run from the repository root with a clean Blender startup scene:
  blender -b --python blender/scripts/generate_hero_architecture.py -- --out blender/projects/hero_architecture_source.blend

Optional preview render:
  blender -b --python blender/scripts/generate_hero_architecture.py -- --out blender/projects/hero_architecture_source.blend --render blender/reports/hero_architecture_overview.png

Outputs:
  EXPORT_hero_tam_quan
  EXPORT_hero_main_hall
  EXPORT_district_bell_pavilion / EXPORT_district_drum_pavilion
  EXPORT_district_monk_quarters / EXPORT_district_stone_pagoda
  EXPORT_district_sutra_library

This creates a detailed procedural authoring base, not an accepted AAA asset.
Materials are preview-grade procedural Blender materials; bake/author glTF PBR maps
and perform visual/runtime review before production integration. No collision,
navmesh, region manifest, existing scene or source asset is modified.
"""
import bpy
import math
import os
import random
import re
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import script_args
from mathutils import Matrix, Vector

SEED = 20261112
random.seed(SEED)
args = script_args()


def arg(name, default):
    return args[args.index(name) + 1] if name in args else default


OUTPUT = os.path.abspath(arg("--out", "blender/projects/hero_architecture_source.blend"))
RENDER = os.path.abspath(arg("--render", "")) if "--render" in args else ""
scene = bpy.context.scene

# Refuse to clear or reuse an authored scene. The generator is intentionally standalone.
startup_names = {"Camera", "Cube", "Light"}
custom = [obj.name for obj in scene.objects if obj.name not in startup_names]
if custom:
    raise SystemExit("Refusing to modify a non-empty scene. Run Blender without an input .blend file.")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for col in list(bpy.data.collections):
    if col.users == 0:
        bpy.data.collections.remove(col)

scene.unit_settings.system = "METRIC"
available_engines = bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in available_engines else "BLENDER_EEVEE"
scene.render.resolution_x = 1600
scene.render.resolution_y = 1000
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.fps = 30

def new_collection(name):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col

gate_col = new_collection("EXPORT_hero_tam_quan")
hall_col = new_collection("EXPORT_hero_main_hall")
preview_col = new_collection("QA_preview_rig")
source_col = new_collection("ASSET_LIBRARY_architecture_sources")


def game_to_blender(p):
    x, y, z = p
    return (x, -z, y)


def safe_name(value):
    value = value.lower().replace("-", "m").replace(".", "p")
    value = re.sub(r"[^a-z0-9_]+", "_", value)
    return re.sub(r"_+", "_", value).strip("_")


def make_material(name, color, roughness, metallic=0.0, noise_scale=7.0, bump_strength=0.12):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = noise_scale
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.72
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.18
    ramp.color_ramp.elements[0].color = (*(c * 0.72 for c in color), 1.0)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = (*(min(1.0, c * 1.18) for c in color), 1.0)
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.035
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mat["bw_material_status"] = "procedural_preview_not_glb_baked"
    return mat


STONE = make_material("BW_HERO_weathered_limestone", (0.43, 0.38, 0.29), 0.9, noise_scale=18, bump_strength=0.18)
STONE_TRIM = make_material("BW_HERO_cut_limestone", (0.62, 0.54, 0.40), 0.82, noise_scale=24, bump_strength=0.1)
WOOD = make_material("BW_HERO_aged_dark_teak", (0.14, 0.055, 0.026), 0.72, noise_scale=5, bump_strength=0.22)
LACQUER = make_material("BW_HERO_muted_red_lacquer", (0.29, 0.055, 0.035), 0.4, noise_scale=9, bump_strength=0.08)
ROOF_A = make_material("BW_HERO_terracotta_tile_a", (0.25, 0.075, 0.043), 0.84, noise_scale=13, bump_strength=0.16)
ROOF_B = make_material("BW_HERO_terracotta_tile_b", (0.31, 0.105, 0.062), 0.82, noise_scale=13, bump_strength=0.16)
ROOF_C = make_material("BW_HERO_terracotta_tile_c", (0.20, 0.055, 0.034), 0.88, noise_scale=13, bump_strength=0.16)
BRONZE = make_material("BW_HERO_aged_bronze", (0.32, 0.22, 0.095), 0.42, metallic=0.68, noise_scale=11, bump_strength=0.1)
DARK = make_material("BW_HERO_opening_shadow", (0.025, 0.018, 0.014), 0.95)


def mesh_object(name, game_vertices, faces, target, materials=(), material_ids=None, bevel=0.0, solidify=0.0):
    name = safe_name(name)
    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata([game_to_blender(v) for v in game_vertices], [], faces)
    for material in materials:
        mesh.materials.append(material)
    mesh.update()
    if material_ids:
        for poly, material_id in zip(mesh.polygons, material_ids):
            poly.material_index = material_id
    obj = bpy.data.objects.new(name, mesh)
    target.objects.link(obj)
    if bevel:
        mod = obj.modifiers.new("crafted_edge_bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        obj.modifiers.new("weighted_corner_normals", "WEIGHTED_NORMAL")
    if solidify:
        mod = obj.modifiers.new("solid_roof_or_panel_thickness", "SOLIDIFY")
        mod.thickness = solidify
        mod.offset = -1.0
    obj["asset_role"] = "hero_architecture_visual"
    return obj


def box(name, center, size, target, material, bevel=0.04):
    x, y, z = center
    sx, sy, sz = (v / 2 for v in size)
    verts = [(x-sx,y-sy,z-sz),(x+sx,y-sy,z-sz),(x+sx,y+sy,z-sz),(x-sx,y+sy,z-sz),
             (x-sx,y-sy,z+sz),(x+sx,y-sy,z+sz),(x+sx,y+sy,z+sz),(x-sx,y+sy,z+sz)]
    faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    return mesh_object(name, verts, faces, target, (material,), bevel=bevel)


def cylinder(name, center, radius, depth, target, material, sides=24, bevel=0.018):
    x, y, z = center
    verts = []
    for yy in (y-depth/2, y+depth/2):
        for i in range(sides):
            a = math.tau * i / sides
            verts.append((x + math.cos(a)*radius, yy, z + math.sin(a)*radius))
    faces = [tuple(range(sides)), tuple(range(sides*2-1, sides-1, -1))]
    for i in range(sides):
        j = (i+1) % sides
        faces.append((i, sides+i, sides+j, j))
    return mesh_object(name, verts, faces, target, (material,), bevel=bevel)


def beam_between(name, start, end, width, depth, target, material):
    # Build in Blender coordinates so the object origin is at the beam midpoint.
    from mathutils import Vector
    a, b = Vector(game_to_blender(start)), Vector(game_to_blender(end))
    delta = b - a
    length = delta.length
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(a+b)*0.5)
    obj = bpy.context.object
    obj.name = safe_name(name)
    obj.dimensions = (width, depth, length)
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(delta.normalized())
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    for owner in list(obj.users_collection):
        owner.objects.unlink(obj)
    target.objects.link(obj)
    bevel = obj.modifiers.new("crafted_rafter_edge", "BEVEL")
    bevel.width = 0.025
    bevel.segments = 2
    obj.modifiers.new("weighted_corner_normals", "WEIGHTED_NORMAL")
    obj["asset_role"] = "hero_architecture_visual"
    return obj


def torus(name, center, major_radius, minor_radius, target, material):
    bpy.ops.mesh.primitive_torus_add(major_radius=major_radius, minor_radius=minor_radius,
                                    major_segments=36, minor_segments=10,
                                    location=game_to_blender(center))
    obj = bpy.context.object
    obj.name = safe_name(name)
    for owner in list(obj.users_collection):
        owner.objects.unlink(obj)
    target.objects.link(obj)
    obj.data.materials.append(material)
    obj["asset_role"] = "hero_architecture_visual"
    return obj


def lathe_profile(name, cx, base_y, cz, profile, target, material, segments=40):
    """Revolve a Y-up radius profile into a hollow-looking crafted vessel form."""
    vertices, faces = [], []
    for height, radius in profile:
        for index in range(segments):
            angle = math.tau * index / segments
            vertices.append((cx + math.cos(angle) * radius,
                             base_y + height,
                             cz + math.sin(angle) * radius))
    for ring in range(len(profile) - 1):
        for index in range(segments):
            a = ring * segments + index
            b = ring * segments + (index + 1) % segments
            faces.append((a, a + segments, b + segments, b))
    faces.append(tuple(reversed(range(segments))))
    faces.append(tuple((len(profile) - 1) * segments + index for index in range(segments)))
    return mesh_object(name, vertices, faces, target, (material,))


def rotate_mesh_about_game_center(obj, center, angle):
    # Blender primitive operators store vertices in object-local space, while
    # mesh_object creates world-coordinate vertices with a zero object origin.
    # Convert the requested world pivot into the object's local coordinates.
    pivot = Vector(game_to_blender(center)) - obj.location
    rotation = Matrix.Rotation(angle, 3, "Y")
    for vertex in obj.data.vertices:
        vertex.co = pivot + rotation @ (vertex.co - pivot)
    obj.data.update()


def uv_unwrap(obj):
    if obj.type != "MESH" or len(obj.data.polygons) == 0:
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(island_margin=0.015)
        bpy.ops.object.mode_set(mode="OBJECT")
        obj.data.uv_layers.active.name = "UVMap"
    except Exception as exc:
        if obj.mode != "OBJECT":
            bpy.ops.object.mode_set(mode="OBJECT")
        obj["uv_unwrap_warning"] = str(exc)


def column(prefix, x, z, height, radius, target):
    cylinder(prefix+"_foot", (x, 0.24, z), radius*1.55, 0.48, target, STONE_TRIM, 28)
    cylinder(prefix+"_base_ring", (x, 0.55, z), radius*1.22, 0.16, target, BRONZE, 28)
    cylinder(prefix+"_shaft", (x, 0.58+height/2, z), radius, height, target, LACQUER, 48)
    # Turned timber collars and a wider abacus make the column-to-bracket transition legible.
    cylinder(prefix+"_shaft_lower_collar", (x, 0.92, z), radius*1.045, 0.12, target, WOOD, 40)
    cylinder(prefix+"_shaft_upper_collar", (x, height+0.48, z), radius*1.07, 0.14, target, WOOD, 40)
    cylinder(prefix+"_neck", (x, height+0.72, z), radius*1.22, 0.20, target, WOOD, 40)
    box(prefix+"_capital_abacus", (x, height+0.91, z), (radius*3.35, 0.38, radius*2.75), target, WOOD, 0.055)
    box(prefix+"_capital_cushion", (x, height+1.13, z), (radius*2.75, 0.12, radius*2.2), target, LACQUER, 0.035)


def profiled_bracket_arm(name, x, y, z, reach, depth, scale, direction, target, material):
    # Extruded stepped timber profile: a visible bearing seat, cantilever and upturned nose.
    profile = [
        (0.00, 0.00), (0.22, 0.00), (0.22, 0.10),
        (reach*0.62, 0.10), (reach*0.62, 0.19),
        (reach, 0.19), (reach, 0.31),
        (reach*0.56, 0.31), (reach*0.47, 0.23),
        (0.12, 0.23), (0.00, 0.16),
    ]
    vertices = []
    for side_z in (-depth/2, depth/2):
        for px, py in profile:
            vertices.append((x + direction*px*scale, y + py*scale, z + side_z*scale))
    count = len(profile)
    faces = [tuple(range(count-1, -1, -1)), tuple(range(count, count*2))]
    for index in range(count):
        nxt = (index+1) % count
        faces.append((index, nxt, count+nxt, count+index))
    obj = mesh_object(name, vertices, faces, target, (material,), bevel=0.018*scale)
    obj["bw_component_type"] = "profiled_bracket_cantilever"
    return obj


def bracket_set(prefix, x, y, z, scale, target):
    # Keep the assembly modular so each bearing block and cantilever can be reviewed.
    box(prefix+"_bearing_block", (x,y+0.20*scale,z),
        (0.44*scale,0.42*scale,0.52*scale), target, LACQUER, 0.045)
    for level, reach in enumerate((0.68, 0.91, 1.18)):
        direction = -1 if level % 2 == 0 else 1
        base_y = y + (0.13 + level*0.22)*scale
        profiled_bracket_arm(prefix+"_profiled_arm_"+str(level), x, base_y, z,
                             reach, 0.38, scale, direction, target, WOOD)
        box(prefix+"_bearing_cap_"+str(level),
            (x+direction*reach*0.90*scale, base_y+0.34*scale, z),
            (0.26*scale,0.12*scale,0.42*scale), target, LACQUER, 0.025)
    box(prefix+"_upper_saddle", (x,y+0.92*scale,z),
        (0.68*scale,0.16*scale,0.56*scale), target, WOOD, 0.035)


def roof_mesh(prefix, cx, cz, half_width, half_depth, ridge_y, eave_y, target):
    # Continuous roof substrate with raised corners and a separate overlapping tile field.
    verts, faces = [], []
    nx, nt = 36, 18
    for side in (-1, 1):
        base = len(verts)
        for ix in range(nx+1):
            u = -1.0 + 2.0*ix/nx
            for it in range(nt+1):
                t = it/nt
                lift = 0.78 * (abs(u)**4) * (t**2)
                verts.append((cx+u*half_width, ridge_y+(eave_y-ridge_y)*t+lift, cz+side*half_depth*t))
        for ix in range(nx):
            for it in range(nt):
                a = base + ix*(nt+1)+it
                b, c, d = a+nt+1, a+nt+2, a+1
                faces.append((a,b,c,d) if side < 0 else (d,c,b,a))
    mesh_object(prefix+"_continuous_roof_substrate", verts, faces, target, (WOOD,), solidify=0.24)

    tile_verts, tile_faces, tile_ids = [], [], []
    columns, rows, sub = (8, 6, 2) if half_width < 3.5 else (22, 11, 2)
    for side in (-1, 1):
        for row in range(rows):
            # Alternate course offsets and leave a narrow shadow joint between tile units.
            stagger = (0.5 / columns) if row % 2 else 0.0
            for col in range(columns):
                u0 = -1.0 + 2.0*(col/columns + stagger)
                u1 = -1.0 + 2.0*((col+1)/columns + stagger)
                u0, u1 = max(-1.0, u0 + 0.002), min(1.0, u1 - 0.002)
                if u1 - u0 <= 0.01:
                    continue
                t0 = max(0.0, row/rows + 0.002)
                t1 = min(1.0, (row+1)/rows - 0.002)
                base = len(tile_verts)
                for iu in range(sub+1):
                    u = u0 + (u1-u0)*iu/sub
                    for it in range(sub+1):
                        t = t0 + (t1-t0)*it/sub
                        # A subtle crown across each clay tile catches grazing light.
                        crown = 0.026 * math.sin(math.pi * iu/sub)
                        y = ridge_y+(eave_y-ridge_y)*t+0.78*(abs(u)**4)*(t**2)+0.045+crown
                        tile_verts.append((cx+u*half_width, y, cz+side*half_depth*t))
                for iu in range(sub):
                    for it in range(sub):
                        a = base+iu*(sub+1)+it
                        b, c, d = a+sub+1, a+sub+2, a+1
                        tile_faces.append((a,b,c,d) if side < 0 else (d,c,b,a))
                        tile_ids.append(random.choices((0,1,2),(0.62,0.25,0.13))[0])
    mesh_object(prefix+"_individual_terracotta_tile_field", tile_verts, tile_faces, target,
                (ROOF_A, ROOF_B, ROOF_C), tile_ids, solidify=0.055)

    # Exposed timber rafters and eave fascia create a readable layered roof edge.
    for side in (-1, 1):
        box(prefix+"_eave_fascia_"+str(side),
            (cx, eave_y+0.08, cz+side*half_depth),
            (half_width*2+0.34, 0.34, 0.42), target, WOOD, 0.055)
        for index in range(17):
            x = cx-half_width+0.28+index*((half_width*2-0.56)/16)
            beam_between(prefix+"_exposed_rafter_%s_%02d"%(side,index),
                         (x, ridge_y-0.12, cz),
                         (x, eave_y-0.22, cz+side*(half_depth+0.12)),
                         0.14, 0.18, target, WOOD)
    box(prefix+"_ridge_cap", (cx,ridge_y+0.16,cz), (half_width*2+0.9,0.34,0.56), target, ROOF_A, 0.08)
    beam_between(prefix+"_ridge_raised_bead",
                 (cx-half_width-0.35, ridge_y+0.34, cz),
                 (cx+half_width+0.35, ridge_y+0.34, cz),
                 0.22, 0.22, target, ROOF_A)
    for side in (-1,1):
        for sign in (-1,1):
            cylinder(prefix+"_ridge_end_ornament", (cx+sign*half_width,eave_y+0.45,cz+side*half_depth),
                     0.18,0.82,target,BRONZE,16)


def make_gate():
    target = gate_col
    # Existing anchor remains (0, 0, 20); central opening stays clear.
    box("arch_tam_quan_stone_plinth", (0,0.26,20), (13.8,0.52,8.2), target, STONE, 0.12)
    # Two structural column rows give the gate real architectural depth.
    # The four transverse positions preserve three clear passage bays.
    for row_index, z in enumerate((16.5, 23.5)):
        for index, x in enumerate((-5.4,-1.85,1.85,5.4)):
            h = 6.1 if abs(x) < 2 else 5.35
            column("arch_tam_quan_column_r%02d_c%02d"%(row_index,index), x, z, h, 0.34, target)
    # Continuous front/rear tie beams sit directly over their column rows.
    for z in (16.5,23.5):
        box("arch_tam_quan_crossbeam_"+str(z), (0,6.8,z), (13.1,0.58,0.62), target, WOOD, 0.07)
    box("arch_tam_quan_upper_frieze", (0,7.35,20), (12.8,0.72,1.35), target, LACQUER, 0.08)
    box("arch_tam_quan_signboard_frame", (0,7.42,19.27), (3.5,0.22,0.88), target, WOOD, 0.06)
    box("arch_tam_quan_signboard_blank", (0,7.43,19.25), (3.12,0.08,0.56), target, STONE_TRIM, 0.025)
    # No generated pseudo-calligraphy: sign face remains blank for reviewed Vietnamese lettering.
    for row_index, z in enumerate((16.5,23.5)):
        for x in (-4.9,-1.85,1.85,4.9):
            bracket_set("arch_tam_quan_dougong_r%02d_"%row_index+str(x), x, 6.45, z, 0.78, target)
    roof_mesh("arch_tam_quan_roof", 0, 20, 7.5, 5.0, 9.15, 7.0, target)
    for x in (-5.35,-1.85,1.85,5.35):
        for z in (17.0,23.0):
            cylinder("arch_tam_quan_base_bronze_boss", (x,0.82,z), 0.12, 0.08, target, BRONZE, 16)
    target["asset_id"] = "hero_tam_quan"
    target["anchor_game_xyz"] = [0,0,20]
    target["status"] = "PROCEDURAL_BASE"
    target["asset_tier"] = "HERO"
    target["production_status"] = "PROCEDURAL_BASE"
    target["design_intent"] = "three_bay_vietnamese_buddhist_gate"
    target["passage_bays"] = 3
    target["structural_column_rows"] = 2
    target["primary_passage_clearance_required"] = True
    target["visual_review_required"] = True
    target["source_generator"] = "generate_hero_architecture.py"
    target["visual_only"] = True
    target["signage"] = "blank_review_required"
    target["collision"] = False


def make_main_hall():
    target = hall_col
    # Existing anchor remains (0, 0, -22); preserve front approach and central doorway.
    box("arch_main_hall_stone_plinth", (0,0.42,-22.8), (23.0,0.84,15.2), target, STONE, 0.16)
    box("arch_main_hall_upper_stone_course", (0,0.93,-22.8), (22.2,0.18,14.5), target, STONE_TRIM, 0.055)
    for z in (-29.1,-16.5):
        for x in (-9.4,-4.7,0,4.7,9.4):
            column("arch_main_hall_column_%s_%s"%(str(x),str(z)),x,z,6.1,0.34,target)
    # Rear and side walls sit behind the colonnade; front remains open at the central entry.
    box("arch_main_hall_rear_wall",(0,3.7,-29.05),(19.2,5.6,0.42),target,LACQUER,0.05)
    for x in (-9.75,9.75):
        box("arch_main_hall_side_wall_"+str(x),(x,3.7,-22.6),(0.42,5.6,12.2),target,LACQUER,0.05)
    box("arch_main_hall_door_shadow",(0,3.05,-16.38),(5.0,4.7,0.12),target,DARK,0.01)
    for x in (-2.1,2.1):
        box("arch_main_hall_door_leaf_"+str(x),(x,2.95,-16.22),(1.9,4.25,0.18),target,LACQUER,0.04)
        for y in (1.35,2.25,3.25,4.15):
            box("arch_main_hall_door_rail_%s_%s"%(x,y),(x,y,-16.1),(1.55,0.075,0.06),target,WOOD,0.015)
        for dx in (-0.58,-0.2,0.2,0.58):
            box("arch_main_hall_door_lattice_%s_%s"%(x,dx),(x+dx,2.95,-16.1),(0.055,3.0,0.055),target,WOOD,0.012)
    # Structural beams, visible purlins and bracket sets.
    for z in (-29.2,-26.0,-22.8,-19.6,-16.4):
        box("arch_main_hall_longitudinal_beam_"+str(z),(0,6.55,z),(21.2,0.42,0.46),target,WOOD,0.05)
    for z in (-29.0,-16.5):
        for x in (-9.4,-4.7,0,4.7,9.4):
            bracket_set("arch_main_hall_dougong_%s_%s"%(x,z),x,6.2,z,0.92,target)
    # Roof framing is represented by exposed rafters beneath the tiled roof.
    for side in (-1,1):
        for i in range(19):
            x = -10.6 + i*1.18
            beam_between("arch_main_hall_rafter_%s_%02d"%(side,i),
                         (x,10.25,-22.8),(x,6.82,-22.8+side*9.3),0.14,0.16,target,WOOD)
    roof_mesh("arch_main_hall_roof",0,-22.8,12.3,9.5,10.45,7.05,target)
    # Entry stair and side balustrade; center remains clear.
    for step in range(4):
        y = 0.15 + step*0.18
        z = -15.0 - step*0.55
        box("arch_main_hall_entry_step_%02d"%step,(0,y,z),(8.0,0.3,0.72),target,STONE_TRIM,0.035)
    for x in (-4.45,4.45):
        for i in range(5):
            z = -15.2-i*0.52
            cylinder("arch_main_hall_baluster_%s_%02d"%(x,i),(x,0.92,z),0.095,0.92,target,STONE_TRIM,12)
        box("arch_main_hall_balustrade_rail_"+str(x),(x,1.42,-16.2),(0.22,0.18,3.2),target,STONE,0.04)
    target["asset_id"] = "hero_main_hall"
    target["anchor_game_xyz"] = [0,0,-22]
    target["status"] = "PROCEDURAL_BASE"
    target["visual_only"] = True
    target["collision"] = False

def make_district_hall(asset_id, center_x, center_z, half_width, half_depth,
                       wall_height, open_pavilion=False, has_drum=False):
    target = new_collection("EXPORT_" + asset_id)
    box(asset_id + "_stone_plinth", (center_x, 0.30, center_z),
        (half_width*2 + 0.9, 0.60, half_depth*2 + 0.9), target, STONE, 0.10)
    for row_z in (-half_depth + 0.30, half_depth - 0.30):
        for col_x in (-half_width + 0.32, 0.0, half_width - 0.32):
            column(asset_id + "_column_%s_%s" % (safe_name(str(col_x)), safe_name(str(row_z))),
                   center_x + col_x, center_z + row_z, wall_height - 0.25, 0.22, target)
        box(asset_id + "_front_or_rear_beam_" + safe_name(str(row_z)),
            (center_x, wall_height + 0.88, center_z + row_z),
            (half_width*2, 0.42, 0.40), target, WOOD, 0.045)
    for side_x in (-half_width + 0.30, half_width - 0.30):
        box(asset_id + "_side_beam_" + safe_name(str(side_x)),
            (center_x + side_x, wall_height + 0.88, center_z),
            (0.40, 0.42, half_depth*2), target, WOOD, 0.045)
    if not open_pavilion:
        box(asset_id + "_rear_wall", (center_x, wall_height*0.49, center_z-half_depth+0.20),
            (half_width*2-0.55, wall_height*0.96, 0.24), target, LACQUER, 0.035)
        box(asset_id + "_front_facade_wall", (center_x, wall_height*0.49, center_z+half_depth-0.34),
            (half_width*2-0.55, wall_height*0.96, 0.24), target, LACQUER, 0.035)
        for side_x in (-1, 1):
            box(asset_id + "_side_wall_" + str(side_x),
                (center_x + side_x*(half_width-0.20), wall_height*0.49, center_z),
                (0.24, wall_height*0.96, half_depth*2-0.45), target, LACQUER, 0.035)
        for side_x in (-0.86, 0.86):
            if asset_id == "district_sutra_library":
                door_x, door_width = center_x + side_x*0.72, 1.25
            elif asset_id == "district_monk_quarters":
                door_x, door_width = center_x + side_x*0.58, 1.12
            else:
                door_x, door_width = center_x + side_x*0.82*half_width, half_width*0.55
            door_front = center_z + half_depth - 0.02
            box(asset_id + "_entry_door_" + str(side_x),
                (door_x, wall_height*0.48, door_front-0.10),
                (door_width, wall_height*0.86, 0.14), target, WOOD, 0.035)
            for frame_x in (-1, 1):
                box(asset_id + "_entry_frame_post_" + str(side_x) + "_" + str(frame_x),
                    (door_x + frame_x*(door_width/2+0.075), wall_height*0.48, door_front),
                    (0.13, wall_height*0.94, 0.16), target, STONE_TRIM, 0.025)
            box(asset_id + "_entry_frame_lintel_" + str(side_x),
                (door_x, wall_height*0.93, door_front),
                (door_width+0.30, 0.20, 0.16), target, WOOD, 0.025)
            for rail_y in (wall_height*0.22, wall_height*0.42, wall_height*0.64, wall_height*0.82):
                box(asset_id + "_door_rail_" + str(side_x) + "_" + safe_name(str(rail_y)),
                    (door_x, rail_y, door_front+0.015),
                    (door_width*0.78, 0.075, 0.035), target, LACQUER, 0.012)
    if asset_id == "district_sutra_library":
        # Open-backed interior shelves and individually modeled sutra volumes make
        # this asset read as a library instead of another generic temple shell.
        shelf_z = center_z - half_depth + 0.62
        for shelf_index, shelf_y in enumerate((1.05, 2.15, 3.25)):
            box("district_sutra_library_shelf_%02d" % shelf_index,
                (center_x, shelf_y, shelf_z), (half_width*1.48, 0.14, 0.48), target, WOOD, 0.025)
            for volume_index in range(10):
                book_x = center_x - half_width*0.69 + volume_index*(half_width*1.38/9)
                book_height = 0.54 + 0.08*((volume_index+shelf_index) % 3)
                book_mat = (LACQUER, WOOD, STONE_TRIM)[(volume_index+shelf_index) % 3]
                box("district_sutra_library_volume_%02d_%02d" % (shelf_index, volume_index),
                    (book_x, shelf_y+0.34, shelf_z+0.02), (0.26, book_height, 0.31),
                    target, book_mat, 0.018)
        box("district_sutra_library_blank_sign_frame",
            (center_x, wall_height+0.18, center_z+half_depth+0.12),
            (2.5, 0.76, 0.16), target, WOOD, 0.045)
        box("district_sutra_library_blank_sign_face",
            (center_x, wall_height+0.18, center_z+half_depth+0.22),
            (2.18, 0.48, 0.05), target, STONE_TRIM, 0.025)
        # Glazed/open lattice panels expose the sutra volumes so the library's
        # function reads from the approach even when its doors are closed.
        window_z = center_z + half_depth
        for side in (-1, 1):
            window_x = center_x + side*3.55
            box("district_sutra_library_lattice_window_%s" % side,
                (window_x, 2.25, window_z), (1.28, 1.42, 0.07), target, DARK, 0.015)
            for frame_side in (-1, 1):
                box("district_sutra_library_window_jamb_%s_%s" % (side,frame_side),
                    (window_x+frame_side*0.68, 2.25, window_z+0.06),
                    (0.10, 1.55, 0.09), target, WOOD, 0.018)
            for rail_y in (1.47, 2.24, 3.01):
                box("district_sutra_library_window_rail_%s_%s" % (side,safe_name(str(rail_y))),
                    (window_x, rail_y, window_z+0.06), (1.42,0.09,0.09), target, WOOD, 0.016)
            for volume_index in range(5):
                volume_x = window_x - 0.47 + volume_index*0.235
                volume_color = (STONE_TRIM, ROOF_A, WOOD, LACQUER, ROOF_B)[volume_index]
                box("district_sutra_library_window_volume_%s_%02d" % (side,volume_index),
                    (volume_x, 2.16, window_z+0.035), (0.17,0.48,0.035), target, volume_color, 0.012)
    elif asset_id == "district_monk_quarters":
        # Repeated shutters and a shared raised veranda establish a residential
        # rhythm distinct from the shrine and library buildings.
        porch_z = center_z + half_depth + 0.22
        box("district_monk_quarters_veranda", (center_x, 0.62, porch_z),
            (half_width*2+0.55, 0.24, 1.05), target, WOOD, 0.045)
        quarter_window_x = (-4.6, -1.6, 1.6, 4.6)
        for bay_index, bay_offset in enumerate(quarter_window_x):
            bay_x = center_x + bay_offset
            box("district_monk_quarters_shutter_recess_%02d" % bay_index,
                (bay_x, wall_height*0.59, center_z+half_depth-0.16),
                (0.98, 0.92, 0.08), target, DARK, 0.012)
            for slat in range(5):
                box("district_monk_quarters_shutter_slat_%02d_%02d" % (bay_index, slat),
                    (bay_x-0.39+slat*0.195, wall_height*0.59, center_z+half_depth-0.10),
                    (0.055, 0.82, 0.045), target, LACQUER, 0.012)
            box("district_monk_quarters_shutter_header_%02d" % bay_index,
                (bay_x, wall_height*0.59+0.52, center_z+half_depth-0.08),
                (1.12, 0.10, 0.08), target, WOOD, 0.018)
        for step in range(3):
            box("district_monk_quarters_veranda_step_%02d" % step,
                (center_x, 0.18+step*0.14, porch_z+0.62+step*0.24),
                (half_width*1.15, 0.22, 0.42), target, STONE_TRIM, 0.025)
    ridge = wall_height + 2.65
    eave = wall_height + 1.15
    roof_mesh(asset_id + "_roof", center_x, center_z,
              half_width + 0.55, half_depth + 0.55, ridge, eave, target)
    if asset_id == "district_bell_pavilion":
        bell_y = wall_height*0.53
        box(asset_id + "_bell_suspension_beam", (center_x, wall_height+0.62, center_z),
            (1.2, 0.20, 0.20), target, WOOD, 0.035)
        cylinder(asset_id + "_bell_chain_upper", (center_x, wall_height+0.18, center_z),
                 0.055, 0.72, target, BRONZE, 12, 0.008)
        torus(asset_id + "_bell_crown_ring", (center_x, bell_y+1.18, center_z),
              0.22, 0.045, target, BRONZE)
        lathe_profile(asset_id + "_bell_flared_body", center_x, bell_y, center_z,
                      ((0.00,0.29),(0.08,0.43),(0.22,0.46),(0.42,0.40),
                       (0.72,0.32),(1.00,0.25),(1.16,0.23)), target, BRONZE, 48)
        torus(asset_id + "_bell_lip", (center_x, bell_y+0.06, center_z),
              0.43, 0.055, target, STONE_TRIM)
        torus(asset_id + "_bell_neck_band", (center_x, bell_y+0.94, center_z),
              0.27, 0.035, target, STONE_TRIM)
        cylinder(asset_id + "_bell_clapper", (center_x, bell_y-0.19, center_z),
                 0.045, 0.45, target, WOOD, 12, 0.006)
        sphere = bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10,
                    radius=0.085, location=game_to_blender((center_x,bell_y-0.42,center_z)))
        clapper = bpy.context.object
        clapper.name = safe_name(asset_id + "_bell_clapper_tip")
        for owner in list(clapper.users_collection): owner.objects.unlink(clapper)
        target.objects.link(clapper)
        clapper.data.materials.append(BRONZE)
    if has_drum:
        drum_y = wall_height*0.58
        # Timber trestles carry the horizontal barrel drum; bronze hoops and
        # decorated end plates remain visible from the pavilion opening.
        for x_sign in (-1, 1):
            support_x = center_x + x_sign*0.60
            beam_between(asset_id+"_drum_trestle_leg_a_"+str(x_sign),
                         (support_x,0.58,center_z-0.62),(support_x,drum_y+0.10,center_z-0.20),
                         0.12,0.12,target,WOOD)
            beam_between(asset_id+"_drum_trestle_leg_b_"+str(x_sign),
                         (support_x,0.58,center_z+0.62),(support_x,drum_y+0.10,center_z+0.20),
                         0.12,0.12,target,WOOD)
            box(asset_id+"_drum_saddle_"+str(x_sign),(support_x,drum_y+0.10,center_z),
                (0.22,0.13,0.72),target,WOOD,0.025)
        drum = cylinder(asset_id + "_ceremonial_drum", (center_x, drum_y, center_z),
                        0.48, 1.10, target, LACQUER, 40, 0.045)
        rotate_mesh_about_game_center(drum, (center_x, wall_height*0.58, center_z), math.pi / 2)
        for side in (-1, 1):
            head = cylinder(asset_id + "_drum_head_" + str(side),
                            (center_x + side*0.57, drum_y, center_z),
                            0.43, 0.035, target, STONE_TRIM, 32, 0.008)
            rotate_mesh_about_game_center(
                head, (center_x + side*0.57, drum_y, center_z), math.pi / 2)
            head_ring = torus(asset_id + "_drum_head_ring_" + str(side),
                              (center_x + side*0.59, drum_y, center_z), 0.41, 0.035, target, BRONZE)
            rotate_mesh_about_game_center(head_ring,
                (center_x + side*0.59, drum_y, center_z), math.pi / 2)
        for hoop_index, hoop_x in enumerate((-0.30,0.0,0.30)):
            hoop = torus(asset_id+"_drum_bronze_hoop_%02d"%hoop_index,
                         (center_x+hoop_x,drum_y,center_z),0.47,0.025,target,BRONZE)
            rotate_mesh_about_game_center(hoop,(center_x+hoop_x,drum_y,center_z),math.pi/2)
    target["asset_id"] = asset_id
    target["anchor_game_xyz"] = [center_x, 0, center_z]
    target["status"] = "PROCEDURAL_BASE"
    target["asset_tier"] = "ENVIRONMENT"
    target["visual_only"] = True
    target["collision"] = False
    target["visual_review_required"] = True
    target["material_status"] = "procedural_preview_only"
    return target

def make_district_pagoda(center_x, center_z):
    asset_id = "district_stone_pagoda"
    target = new_collection("EXPORT_" + asset_id)
    cylinder(asset_id + "_octagonal_base", (center_x, 0.38, center_z), 2.6, 0.76, target, STONE, 8, 0.06)
    cylinder(asset_id + "_upper_plinth", (center_x, 0.86, center_z), 2.12, 0.22, target, STONE_TRIM, 8, 0.035)
    cylinder(asset_id + "_lower_moulding", (center_x, 1.02, center_z), 1.92, 0.14, target, STONE, 8, 0.02)
    for index, (width, height, level_y) in enumerate(((1.75, 2.5, 2.25), (1.28, 2.0, 4.9), (0.90, 1.7, 7.0))):
        cylinder(asset_id + "_shaft_%02d" % index, (center_x, level_y, center_z), width, height, target, STONE, 8, 0.06)
        torus(asset_id + "_shaft_belt_%02d" % index,
              (center_x, level_y-height*0.43, center_z), width*0.93, 0.065, target, STONE_TRIM)
        niche_height = height*0.42
        niche_width = width*0.48
        niche_z = center_z + width*0.87
        box(asset_id + "_empty_shrine_niche_%02d" % index,
            (center_x, level_y, niche_z), (niche_width, niche_height, 0.10), target, DARK, 0.02)
        for frame_x in (-1, 1):
            box(asset_id + "_niche_jamb_%02d_%s" % (index, frame_x),
                (center_x+frame_x*(niche_width/2+0.07), level_y, niche_z+0.07),
                (0.12, niche_height+0.16, 0.14), target, STONE_TRIM, 0.025)
        box(asset_id + "_niche_lintel_%02d" % index,
            (center_x, level_y+niche_height/2+0.07, niche_z+0.07),
            (niche_width+0.26, 0.13, 0.14), target, STONE_TRIM, 0.025)
        box(asset_id + "_niche_sill_%02d" % index,
            (center_x, level_y-niche_height/2-0.07, niche_z+0.07),
            (niche_width+0.26, 0.13, 0.14), target, STONE_TRIM, 0.025)
        roof_mesh(asset_id + "_tier_%02d" % index, center_x, center_z,
                  width + 0.75, width + 0.75, level_y + height*0.62,
                  level_y + height*0.38, target)
    for tier in range(5):
        cylinder(asset_id + "_finial_%02d" % tier,
                 (center_x, 8.55 + tier*0.23, center_z), max(0.05, 0.20-tier*0.027),
                 0.18, target, BRONZE, 12, 0.01)
    target["asset_id"] = asset_id
    target["anchor_game_xyz"] = [center_x, 0, center_z]
    target["status"] = "PROCEDURAL_BASE"
    target["asset_tier"] = "ENVIRONMENT"
    target["visual_only"] = True
    target["collision"] = False
    target["visual_review_required"] = True
    target["material_status"] = "procedural_preview_only"
    return target

def make_district_library_and_quarters():
    library = make_district_hall("district_sutra_library", 0.0, 48.0, 6.0, 4.3, 4.5)
    library["design_intent"] = "compact_raised_timber_sutra_library"
    quarters = make_district_hall("district_monk_quarters", 22.0, 48.0, 7.0, 4.5, 3.8)
    quarters["design_intent"] = "long_modest_timber_monk_residence"
    make_district_hall("district_bell_pavilion", -22.0, 48.0, 3.5, 3.5, 4.4,
                       open_pavilion=True)
    make_district_hall("district_drum_pavilion", -38.0, 48.0, 3.5, 3.5, 4.4,
                       open_pavilion=True, has_drum=True)
    make_district_pagoda(40.0, 48.0)


make_gate()
make_main_hall()
make_district_library_and_quarters()

# Defer UV generation until the atlas bake stage. Smart-projecting every tiny
# rafter and tile independently is slow and creates overlapping islands once
# the collection is combined for production textures.
for col in [col for col in bpy.data.collections if col.name.startswith("EXPORT_")]:
    col["uv_status"] = "pending_collection_atlas_bake"
    col["material_status"] = "procedural_preview_only"
    col["export_status"] = "not_yet_exported_or_validated"

# Preview camera and neutral material-review lighting are kept out of export collections.
from mathutils import Vector
bpy.ops.object.camera_add(location=(38,34,45))
camera = bpy.context.object
camera.name = "QA_architecture_overview_camera"
camera.rotation_euler = (Vector((0,4,0))-camera.location).to_track_quat("-Z","Y").to_euler()
camera.data.lens = 42
for owner in list(camera.users_collection):
    owner.objects.unlink(camera)
preview_col.objects.link(camera)
scene.camera = camera

bpy.ops.object.light_add(type="AREA", location=(4,28,18))
key = bpy.context.object
key.name = "QA_large_softbox_key"
key.data.energy = 5200
key.data.shape = "DISK"
key.data.size = 18
for owner in list(key.users_collection):
    owner.objects.unlink(key)
preview_col.objects.link(key)

bpy.ops.object.light_add(type="AREA", location=(-24,15,-8))
fill = bpy.context.object
fill.name = "QA_soft_fill"
fill.data.energy = 2600
fill.data.shape = "DISK"
fill.data.size = 16
for owner in list(fill.users_collection):
    owner.objects.unlink(fill)
preview_col.objects.link(fill)

world = bpy.data.worlds.get("World") or bpy.data.worlds.new("BW_QA_neutral_world")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.22,0.25,0.30,1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35
scene.view_settings.view_transform = "AgX"
scene["bw_architecture_generator_version"] = "1.3"
scene["bw_architecture_seed"] = SEED
scene["bw_architecture_status"] = "PROCEDURAL_BASE"
scene["bw_art_direction"] = "docs/CINEMATIC_ART_BIBLE.md"

os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUTPUT)
print("Saved standalone hero architecture source:", OUTPUT)
print("Export collections: five district assets plus hero_tam_quan and hero_main_hall")
print("No collision/navmesh/runtime manifest changes were made.")

if RENDER:
    os.makedirs(os.path.dirname(RENDER), exist_ok=True)
    scene.render.filepath = RENDER
    bpy.ops.render.render(write_still=True)
    print("Saved QA overview render:", RENDER)
