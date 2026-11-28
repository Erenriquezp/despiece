"""Bake ambient occlusion into vertex colours and export a GLB.

Run headless; never saves the source .blend:
    blender --background --factory-startup <source.blend> --python-exit-code 1 --python bake_vertex_ao.py -- --out <file.glb>

Design reference: docs/design/visual-and-render-design.md §4.2 and §6.
"""
import argparse
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector

# Blender's --python does not add the script directory to the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from ao_settings import AO_DISTANCE, AO_SAMPLES

AO_ATTRIBUTE = "ao"
BEVEL_OBJECTS = {"paneles"}
BEVEL_WIDTH_RATIO = 0.0015  # of the object's bounding-box diagonal
BEVEL_ANGLE_DEGREES = 30.0


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    return parser.parse_args(argv)


def bbox_diagonal(obj):
    corners = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    low = Vector([min(c[axis] for c in corners) for axis in range(3)])
    high = Vector([max(c[axis] for c in corners) for axis in range(3)])
    return (high - low).length


def apply_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    for modifier in list(obj.modifiers):
        if "FINISHED" not in bpy.ops.object.modifier_apply(modifier=modifier.name):
            raise RuntimeError(f"Could not apply modifier {modifier.name} to {obj.name}")


def prepare_geometry(obj):
    if obj.name in BEVEL_OBJECTS:
        bevel = obj.modifiers.new("lookdev_bevel", "BEVEL")
        bevel.segments = 1
        bevel.limit_method = "ANGLE"
        bevel.angle_limit = BEVEL_ANGLE_DEGREES * 3.141592653589793 / 180
        bevel.width = bbox_diagonal(obj) * BEVEL_WIDTH_RATIO
    weighted = obj.modifiers.new("lookdev_weighted_normals", "WEIGHTED_NORMAL")
    weighted.keep_sharp = True
    weighted.weight = 50
    # Topology must be final before baking into per-vertex colours.
    apply_modifiers(obj)
    attribute = obj.data.color_attributes.new(AO_ATTRIBUTE, "BYTE_COLOR", "POINT")
    obj.data.color_attributes.active_color = attribute


def configure_bake(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = AO_SAMPLES
    if scene.world is None:
        scene.world = bpy.data.worlds.new("lookdev_world")
    scene.world.light_settings.distance = AO_DISTANCE


def main():
    args = parse_args()
    scene = bpy.context.scene
    view_layer = bpy.context.view_layer
    meshes = [
        obj for obj in view_layer.objects
        if obj.type == "MESH" and obj.visible_get(view_layer=view_layer) and not obj.hide_render
    ]
    if not meshes:
        raise RuntimeError("No visible meshes to bake")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
        prepare_geometry(obj)
    configure_bake(scene)
    view_layer.objects.active = meshes[0]
    if "FINISHED" not in bpy.ops.object.bake(type="AO", target="VERTEX_COLORS"):
        raise RuntimeError("Vertex AO bake did not finish")

    triangles = sum(sum(len(p.vertices) - 2 for p in obj.data.polygons) for obj in meshes)
    export = bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_vertex_color="ACTIVE",
        export_texcoords=False,
        export_apply=True,
        export_materials="EXPORT",
        use_selection=True,
    )
    if "FINISHED" not in export:
        raise RuntimeError("GLB export did not finish")
    print(json.dumps({"objects": len(meshes), "triangles": triangles}))


main()
