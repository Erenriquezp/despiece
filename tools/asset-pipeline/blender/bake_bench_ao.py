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
from ao_bake import bake_ao, prepare_geometry


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--in", dest="input", required=True)
    parser.add_argument("--out", required=True)
    return parser.parse_args(argv)


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=args.input, merge_vertices=False):
        raise RuntimeError("Bench GLB import did not finish")
    meshes = [obj for obj in bpy.context.view_layer.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError("No bench meshes to bake")
    names = sorted(obj.name for obj in meshes)
    turned = prepare_geometry(meshes)
    bake_ao(meshes)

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
    print(json.dumps({"objects": len(meshes), "names": names, "triangles": triangles, "turnedFaces": turned}))


main()
