"""Shared steps of the vertex AO bakes: outward faces, weighted normals and one bake for all meshes."""

from time import perf_counter

import bmesh
import bpy
import numpy as np

from ao_settings import AO_DISTANCE, AO_SAMPLES

WELD_DISTANCE = 1e-6


def orient_outward(obj):
    """Turn faces that look into their own shell; returns how many were turned.

    Several reference shells are inside out: they shade from behind and their AO bakes black. The
    meshes arrive split at hard edges, so the direction is decided on a welded copy.
    """
    original = bmesh.new()
    original.from_mesh(obj.data)
    original.faces.ensure_lookup_table()
    before = [face.normal.copy() for face in original.faces]
    welded = original.copy()
    source = welded.faces.layers.int.new("source")
    for i, face in enumerate(welded.faces):
        face[source] = i
    bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=WELD_DISTANCE)
    bmesh.ops.recalc_face_normals(welded, faces=welded.faces)
    turned = [original.faces[face[source]] for face in welded.faces if face.normal.dot(before[face[source]]) < 0]
    if turned:
        bmesh.ops.reverse_faces(original, faces=turned)
        original.to_mesh(obj.data)
    welded.free()
    original.free()
    return len(turned)


def prepare_geometry(meshes):
    """Face every mesh outward, weight its normals and add the "ao" colours; returns the faces turned."""
    turned = sum(orient_outward(obj) for obj in meshes)
    for obj in meshes:
        weighted = obj.modifiers.new("ao_weighted_normals", "WEIGHTED_NORMAL")
        weighted.keep_sharp = True
        weighted.weight = 50
    # One evaluation for all meshes: applying the modifiers one by one evaluates the scene each time.
    depsgraph = bpy.context.evaluated_depsgraph_get()
    results = [bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph), depsgraph=depsgraph) for obj in meshes]
    for obj, result in zip(meshes, results):
        obj.modifiers.clear()
        obj.data = result
        colors = result.color_attributes
        colors.active_color = colors.new("ao", "BYTE_COLOR", "POINT")
    return turned


def bake_ao(meshes):
    """Bake AO into the "ao" colours of all meshes and return the seconds it took.

    Cycles syncs the whole scene once per baked object, so the bake runs on one joined copy and the
    colours go back by vertex.
    """
    scene = bpy.context.scene
    view_layer = bpy.context.view_layer
    copies = []
    for i, obj in enumerate(meshes):
        copy = obj.copy()
        copy.data = obj.data.copy()
        count = len(copy.data.vertices)
        for name, values in (("ao_object", np.full(count, i, np.int32)), ("ao_vertex", np.arange(count, dtype=np.int32))):
            copy.data.attributes.new(name, "INT", "POINT").data.foreach_set("value", values)
        scene.collection.objects.link(copy)
        copies.append(copy)
        obj.hide_render = True
    bpy.ops.object.select_all(action="DESELECT")
    for copy in copies:
        copy.select_set(True)
    joined = copies[0]
    view_layer.objects.active = joined
    if len(copies) > 1 and "FINISHED" not in bpy.ops.object.join():
        raise RuntimeError("Could not join the meshes to bake")
    joined.data.color_attributes.active_color = joined.data.color_attributes["ao"]

    scene.render.engine = "CYCLES"
    scene.cycles.samples = AO_SAMPLES
    if scene.world is None:
        scene.world = bpy.data.worlds.new("ao_world")
    scene.world.light_settings.distance = AO_DISTANCE
    start = perf_counter()
    if "FINISHED" not in bpy.ops.object.bake(type="AO", target="VERTEX_COLORS", use_selected_to_active=False):
        raise RuntimeError("Vertex AO bake did not finish")
    seconds = perf_counter() - start

    count = len(joined.data.vertices)
    if count != sum(len(obj.data.vertices) for obj in meshes):
        raise RuntimeError("Joining the meshes changed their vertices")
    owner, vertex, baked = np.empty(count, np.int32), np.empty(count, np.int32), np.empty(count * 4, np.float32)
    joined.data.attributes["ao_object"].data.foreach_get("value", owner)
    joined.data.attributes["ao_vertex"].data.foreach_get("value", vertex)
    joined.data.color_attributes["ao"].data.foreach_get("color", baked)
    baked = baked.reshape(-1, 4)
    for i, obj in enumerate(meshes):
        mine = owner == i
        colors = np.empty((len(obj.data.vertices), 4), np.float32)
        colors[vertex[mine]] = baked[mine]
        obj.data.color_attributes["ao"].data.foreach_set("color", colors.ravel())
        obj.hide_render = False
    data = joined.data
    bpy.data.objects.remove(joined)
    bpy.data.meshes.remove(data)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    view_layer.objects.active = meshes[0]
    return seconds
