"""Bake the assembled hero into point colours while preserving its part-slot nodes."""

import argparse
import json
import struct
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


def glb_counts(filepath, attributes):
    """Vertex and triangle counts per part-slot node of a GLB, checking names and layout."""
    with open(filepath, "rb") as stream:
        magic, version, _, json_length, chunk_type = struct.unpack("<4sIII4s", stream.read(20))
        if (magic, version, chunk_type) != (b"glTF", 2, b"JSON"):
            raise RuntimeError("Expected a glTF 2.0 binary file")
        gltf = json.loads(stream.read(json_length))
    counts = {}
    for node in gltf["nodes"]:
        name = node.get("name", "")
        if name.count("|") != 1 or name in counts or "mesh" not in node:
            raise RuntimeError(f"Invalid or duplicate hero part-slot node: {name!r}")
        primitives = gltf["meshes"][node["mesh"]]["primitives"]
        if len(primitives) != 1 or set(primitives[0]["attributes"]) != attributes:
            raise RuntimeError(f"Invalid vertex layout for hero node {name!r}")
        positions = primitives[0]["attributes"]["POSITION"]
        indices = primitives[0].get("indices")
        triangles = (gltf["accessors"][indices]["count"] if indices is not None else gltf["accessors"][positions]["count"]) // 3
        counts[name] = (gltf["accessors"][positions]["count"], triangles)
    if not counts:
        raise RuntimeError("No hero meshes to bake")
    return counts


def check_counts(expected, actual, stage, what):
    for name, count in expected.items():
        if name not in actual:
            raise RuntimeError(f"{stage}: missing hero node {name!r}")
        if actual[name] != count:
            raise RuntimeError(f"{stage}: {what} count changed for {name!r} ({count} to {actual[name]})")
    for name in actual.keys() - expected.keys():
        raise RuntimeError(f"{stage}: unexpected hero node {name!r}")


def main():
    args = parse_args()
    attributes = {"POSITION", "NORMAL"}
    counts = glb_counts(args.input, attributes)
    vertices = {name: count[0] for name, count in counts.items()}
    triangles_in = {name: count[1] for name, count in counts.items()}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=args.input, merge_vertices=False):
        raise RuntimeError("Hero GLB import did not finish")

    meshes = [obj for obj in bpy.context.view_layer.objects if obj.type == "MESH"]
    check_counts(vertices, {obj.name: len(obj.data.vertices) for obj in meshes}, "GLB import", "vertex")
    # Blender drops degenerate triangles on import; a handful is expected after simplification.
    polygons = {obj.name: len(obj.data.polygons) for obj in meshes}
    dropped = sum(triangles_in.values()) - sum(polygons.values())
    if dropped > 0.001 * sum(triangles_in.values()):
        raise RuntimeError(f"GLB import dropped {dropped} triangles (more than 0.1 %)")
    turned = prepare_geometry(meshes)
    check_counts(vertices, {obj.name: len(obj.data.vertices) for obj in meshes}, "Weighted normals", "vertex")

    bake_seconds = bake_ao(meshes)

    export = bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True,
        export_texcoords=False,
        export_extras=True,
        export_materials="NONE",
        use_selection=True,
    )
    if "FINISHED" not in export:
        raise RuntimeError("Hero GLB export did not finish")
    # The exporter splits vertices where weighted normals differ per corner, so the GLB may gain a few
    # vertices; part identity lives in the node names, so names and triangles are what must survive.
    exported = glb_counts(args.out, attributes | {"COLOR_0"})
    check_counts(polygons, {name: count[1] for name, count in exported.items()}, "GLB export", "triangle")
    triangles = sum(len(obj.data.polygons) for obj in meshes)
    print(json.dumps({"objects": len(meshes), "triangles": triangles, "droppedDegenerate": dropped, "turnedFaces": turned, "bakeSeconds": round(bake_seconds, 3)}))


main()
