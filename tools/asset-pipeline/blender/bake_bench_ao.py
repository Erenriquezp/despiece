"""Bake vertex AO into a bench GLB, keeping its node names and per-slot materials.

Run headless on a GLB written by build-benches.mjs (never on an authoring source):
    blender --background --factory-startup --python-exit-code 1 --python bake_bench_ao.py -- --in <in.glb> --out <out.glb>
"""
import argparse
import json
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from ao_settings import AO_DISTANCE, AO_SAMPLES


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--in", dest="input", required=True)
    parser.add_argument("--out", required=True)
    return parser.parse_args(argv)


def prepare_geometry(obj):
    bpy.context.view_layer.objects.active = obj
    weighted = obj.modifiers.new("bench_weighted_normals", "WEIGHTED_NORMAL")
    weighted.keep_sharp = True
    weighted.weight = 50
    if "FINISHED" not in bpy.ops.object.modifier_apply(modifier=weighted.name):
        raise RuntimeError(f"Could not apply weighted normals to {obj.name}")
    colors = obj.data.color_attributes
    colors.active_color = colors.new("ao", "BYTE_COLOR", "POINT")


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=args.input, merge_vertices=False):
        raise RuntimeError("Bench GLB import did not finish")
    scene = bpy.context.scene
    view_layer = bpy.context.view_layer
    meshes = [obj for obj in view_layer.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError("No bench meshes to bake")
    names = sorted(obj.name for obj in meshes)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
        prepare_geometry(obj)

    scene.render.engine = "CYCLES"
    scene.cycles.samples = AO_SAMPLES
    if scene.world is None:
        scene.world = bpy.data.worlds.new("bench_world")
    scene.world.light_settings.distance = AO_DISTANCE
    view_layer.objects.active = meshes[0]
    if "FINISHED" not in bpy.ops.object.bake(type="AO", target="VERTEX_COLORS", use_selected_to_active=False):
        raise RuntimeError("Bench vertex AO bake did not finish")

    export = bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_vertex_color="ACTIVE",
        export_texcoords=False,
        export_extras=False,
        export_materials="EXPORT",
        use_selection=True,
    )
    if "FINISHED" not in export:
        raise RuntimeError("Bench GLB export did not finish")
    triangles = sum(sum(len(p.vertices) - 2 for p in obj.data.polygons) for obj in meshes)
    print(json.dumps({"objects": len(meshes), "names": names, "triangles": triangles}))


main()
