"""Model the detail parts of the hero: new pieces (brakes, seat, lights, exhaust...) and clean
replacements for the reference parts whose thin shells were broken (fairings, tank, wheels).

    blender --background --factory-startup --python detail_parts.py -- --out details.glb

Pure code, no private input. Nodes are named `<part id>|<slot>`; hero/detail-parts.json holds the
names, systems and explode paths. Units and axes: see kit_geometry.py.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from kit_geometry import (
    FRONT_AXLE, REAR_AXLE, Kit, box, circle, decal, inside, join, lathe, loft, mirror, new_mesh,
    panel, plate, rounded_ring, sheet, smooth_path, surface_hit, text_mesh, tube, bevel_edges, fix_normals,
)

LEFT, RIGHT = 1, -1
TYRE_RADIUS, TYRE_HALF = 53.55, 8.82
RIM_RADIUS, RIM_HALF = 38.8, 7.44


def sided(bm, side):
    return bm if side == LEFT else mirror(bm)


def polar(center, radius, degrees, s=0.0):
    t = math.radians(degrees)
    return (center[0] + radius * math.cos(t), center[1] + radius * math.sin(t), s)


def pin(target, x, v, side, radius=3.3):
    """A kit pin seated in a panel: black collar with a metal core. Returns (collar, core)."""
    location, normal = surface_hit(target, x, v, side)
    collar = lathe(
        [(0, 0.25), (radius * 0.6, 0.25), (radius * 0.66, 0.95), (radius * 0.92, 1.05), (radius, 0.7), (radius, -1.2)],
        location, normal, 24)
    core = lathe([(0, 0.55), (radius * 0.3, 0.55), (radius * 0.42, 0.3), (radius * 0.42, -0.4)], location, normal, 12)
    return collar, core


# --- Wheels -------------------------------------------------------------------------------------

def tyre(center, part, kit):
    """Tyre with a real tread: grooves are cut into a repeating tile and wrapped around the crown."""
    from mathutils.geometry import delaunay_2d_cdt

    repeats = 26
    pitch = 2 * math.pi / repeats
    crown = math.radians(66)  # half angle of the crown arc covered by the tread tile
    cross = 9.6  # crown radius of curvature across the section

    def crown_point(theta, u, depth=0.0):
        # u in [-1, 1] runs across the crown; an ellipse gives the sporty round profile.
        a = u * crown
        r = TYRE_RADIUS - 10.4 + (10.4 - depth) * math.cos(a)
        s = (cross - depth * 0.6) * math.sin(a)
        return Vector((center[0] + r * math.cos(theta), center[1] + r * math.sin(theta), s))

    # Grooves as closed loops in (along, across) tile space, mirrored left and right with a phase.
    def groove(start, end, width):
        path = smooth_path([(start[0], start[1], 0), ((start[0] + end[0]) / 2 - 0.10, (start[1] + end[1]) / 2, 0), (end[0], end[1], 0)], 4)
        left, right = [], []
        for i, p in enumerate(path):
            t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            taper = width * (0.35 + 0.65 * math.sin(math.pi * (0.12 + 0.76 * i / (len(path) - 1))))
            n = Vector((-t.y, t.x, 0)) * taper
            left.append((p + n)[:2])
            right.append((p - n)[:2])
        return left + right[::-1]

    loops = []
    for sign, phase in ((1, 0.0), (-1, 0.5)):
        for start, end, width in (((0.30, 0.10), (0.80, 0.62), 0.050), ((0.10, 0.60), (0.42, 0.93), 0.042)):
            a = (start[0] + phase, start[1] * sign)
            b = (end[0] + phase, end[1] * sign)
            loops.append(groove(a, b, width))

    # Two pitches wide so phased grooves stay whole; the tile repeats over both.
    span = 2
    points, edges = [], []
    columns, rows = 5 * span, 14
    for i in range(columns + 1):
        for j in range(rows + 1):
            points.append((i * span / columns, -1 + 2 * j / rows))
    fixed = [Vector(p) for p in points]
    polygons = []
    for shift in range(span + 1):
        for loop in loops:
            moved = [(x + shift, y) for x, y in loop]
            if min(x for x, _ in moved) < 0.02 or max(x for x, _ in moved) > span - 0.02:
                continue
            polygons.append([Vector(p) for p in moved])
    free = [p for p in fixed if not any(inside(p, g) for g in polygons)]
    verts = list(free)
    for g in polygons:
        base = len(verts)
        verts.extend(g)
        edges.extend((base + i, base + (i + 1) % len(g)) for i in range(len(g)))
    out, _, faces, _, _, _ = delaunay_2d_cdt(verts, edges, [], 0, 1e-6)

    bm = new_mesh()
    depth = 0.75
    for tile in range(repeats // span):
        offset = tile * span
        top = [bm.verts.new(crown_point((p.x + offset) * pitch, p.y)) for p in out]
        floor = {}
        for face in faces:
            c = sum((out[i] for i in face), Vector((0, 0))) / len(face)
            cut = next((g for g in polygons if inside(c, g)), None)
            if cut is None:
                bm.faces.new([top[i] for i in face])
            else:
                low = []
                for i in face:
                    if i not in floor:
                        p = out[i]
                        floor[i] = bm.verts.new(crown_point((p.x + offset) * pitch, p.y, depth))
                    low.append(floor[i])
                bm.faces.new(low)
        # Groove walls join each loop's rim to its floor.
        lookup = {(round(p.x, 5), round(p.y, 5)): i for i, p in enumerate(out)}
        for g in polygons:
            ids = [lookup.get((round(p.x, 5), round(p.y, 5))) for p in g]
            for a, b in zip(ids, ids[1:] + ids[:1]):
                if a is not None and b is not None and a in floor and b in floor:
                    bm.faces.new((top[a], top[b], floor[b], floor[a]))
    fix_normals(bm)

    # Side walls: shoulder, a moulded rim-protector step, and the bead tucked against the rim.
    edge_r = TYRE_RADIUS - 10.4 + 10.4 * math.cos(crown)
    edge_s = cross * math.sin(crown)
    walls = []
    for side in (LEFT, RIGHT):
        profile = [
            (edge_r, edge_s), (46.2, TYRE_HALF), (44.6, TYRE_HALF), (44.3, TYRE_HALF - 0.35), (42.0, 8.35),
            (41.6, 8.6), (40.6, 8.5), (39.4, 7.9), (38.6, 7.1), (38.4, 5.0),
        ]
        walls.append(lathe([(r, s * side) for r, s in profile], (*center, 0), (0, 0, 1), 130))
    kit.emit(part, "rubber", bm, *walls)

    # Raised side-wall lettering, bent around the wheel.
    for side in (LEFT, RIGHT):
        for text, middle in (("DESPIECE", 90), ("400 SPORT", 270)):
            bm = text_mesh(text, 3.1, spacing=1.15)
            for vert in bm.verts:
                angle = math.radians(middle) - side * vert.co.x / 43.2
                r = 43.2 + vert.co.y * 0.74
                s = 8.35 + (r - 42.0) / 2.3 * 0.12 + 0.12
                vert.co = Vector((center[0] + r * math.cos(angle), center[1] + r * math.sin(angle), s * side))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            for face in bm.faces:
                if face.normal.z * side < 0:
                    face.normal_flip()
            kit.emit(part, "absDarkGrey", bm)


def rim(center, part, kit):
    """Ten-spoke wheel: turned barrel, bevelled spokes in pairs, drilled hub and a red pinstripe."""
    barrel = [
        (38.75, 7.0), (38.4, RIM_HALF), (36.6, RIM_HALF), (36.2, 7.1), (35.0, 5.6), (33.2, 4.4), (32.6, 2.5), (32.4, 0),
        (32.6, -2.5), (33.2, -4.4), (35.0, -5.6), (36.2, -7.1), (36.6, -RIM_HALF), (38.4, -RIM_HALF), (38.75, -7.0),
        (37.0, -4.0), (36.2, 0), (37.0, 4.0),
    ]
    meshes = [lathe(barrel, (*center, 0), segments=112, closed=True)]
    for pair in range(5):
        for offset in (-11.5, 11.5):
            outer = 90 + pair * 72 + offset
            inner = 90 + pair * 72 + offset * 0.75
            a = Vector(polar(center, 8.0, inner))
            b = Vector(polar(center, 33.4, outer))
            along = (b - a).normalized()
            across = Vector((0, 0, 1)).cross(along)
            rings = []
            for t, half, deep, lift in ((0, 2.5, 4.6, 0), (0.25, 1.7, 3.9, 0), (0.7, 1.55, 3.3, 0), (1, 2.6, 3.9, 0)):
                c = a.lerp(b, t)
                rings.append([
                    c + across * x + Vector((0, 0, z + lift))
                    for x, z in (
                        (-half, -deep * 0.62), (-half * 0.6, -deep), (half * 0.6, -deep), (half, -deep * 0.62),
                        (half, deep * 0.62), (half * 0.6, deep), (-half * 0.6, deep), (-half, deep * 0.62),
                    )
                ])
            meshes.append(loft(rings))
    hub = [(3.4, 6.4), (6.2, 6.4), (7.0, 5.8), (7.4, 4.8), (10.2, 4.4), (10.9, 3.7), (10.9, -3.7), (10.2, -4.4),
           (7.4, -4.8), (7.0, -5.8), (6.2, -6.4), (3.4, -6.4)]
    meshes.append(lathe(hub, (*center, 0), segments=48, closed=True))
    kit.emit(part, "absBlack", *meshes)
    for side in (LEFT, RIGHT):
        s = (RIM_HALF + 0.06) * side
        kit.emit(part, "absRed", lathe([(37.1, s), (38.1, s), (38.1, s - 0.25 * side), (37.1, s - 0.25 * side)],
                                       (*center, 0), segments=112, closed=True))
        for i in range(5):
            x, v, _ = polar(center, 8.9, 54 + i * 72)
            kit.emit(part, "steel", lathe([(0, 1.0), (0.75, 1.0), (1.0, 0.75), (1.0, -0.4)], (x, v, 4.3 * side), (0, 0, side), 6))


def disc(center, part, s, kit, radius=22.0, inner=14.6, side=LEFT):
    holes = [circle(*center, inner, 60)]
    band = radius - inner
    for i in range(12):
        for r, turn in ((inner + band * 0.27, 0), (inner + band * 0.54, 10), (inner + band * 0.8, 20)):
            x, v, _ = polar(center, r, i * 30 + turn)
            holes.append(circle(x, v, band * 0.085, 8))
    kit.emit(part, "steel", plate(circle(*center, radius, 96), holes, s, 1.1, 0))
    # Floating carrier: a five-arm spider with bobbins at the joint.
    outline = []
    for i in range(6):
        for r, turn in ((inner + 0.7, -7), (inner + 0.7, 7), (inner * 0.68, 16), (inner * 0.61, 30), (inner * 0.68, 44)):
            outline.append(polar(center, r, i * 60 + turn)[:2])
    windows = [circle(*center, 4.3, 24)]
    kit.emit(part, "absBlack", plate(outline, windows, s, 1.5, 0.25))
    for i in range(6):
        x, v, _ = polar(center, inner, i * 60)
        kit.emit(part, "gold", lathe([(0, 1.0), (0.9, 1.0), (1.15, 0.7), (1.15, -1.1)], (x, v, s), (0, 0, side), 12))


def caliper(center, part, angle, s, side, kit, slot="gold", scale=1.0):
    """Radial caliper hugging a disc: arc body, pistons, bridge bolts."""
    def arc(r0, r1, a0, a1, steps=9):
        ring = [polar(center, r1, a0 + (a1 - a0) * i / steps)[:2] for i in range(steps + 1)]
        return ring + [polar(center, r0, a1 - (a1 - a0) * i / steps)[:2] for i in range(steps + 1)]

    half = 24 * scale
    body = plate(arc(15.0, 24.6, angle - half, angle + half), [], s + 3.0 * side, 3.6, 0.7)
    inner = plate(arc(15.0, 24.6, angle - half, angle + half), [], s - 2.6 * side, 2.8, 0.6)
    bridge = plate(arc(22.8, 25.6, angle - half * 0.82, angle + half * 0.82), [], s + 0.2 * side, 8.4, 0.5)
    kit.emit(part, slot, body, inner, bridge)
    for turn in (-0.5, 0.5):
        x, v, _ = polar(center, 19.4, angle + half * turn)
        kit.emit(part, slot, lathe([(0, 1.5), (2.4, 1.5), (3.0, 1.0), (3.2, -0.4)], (x, v, s + 4.8 * side), (0, 0, side), 24))
        kit.emit(part, "absBlack", lathe([(0, 1.75), (1.3, 1.75), (1.5, 1.4)], (x, v, s + 4.8 * side), (0, 0, side), 16))
    for turn in (-0.86, 0, 0.86):
        x, v, _ = polar(center, 23.3, angle + half * turn)
        kit.emit(part, "steel", lathe([(0, 1.2), (0.7, 1.2), (0.9, 0.9), (0.9, -0.4)], (x, v, s + 4.8 * side), (0, 0, side), 6))


def fender(center, part, slot, start, end, radius, half, kit, skirt=6.0, flare=0.0):
    """Mudguard shell swept around a wheel, tapering to rounded tips."""
    steps = 40
    outer = []
    inner = []
    for i in range(steps + 1):
        t = i / steps
        angle = start + (end - start) * t
        tip = min(1, 4.5 * t + 0.42, 4.5 * (1 - t) + 0.42)
        tip = math.sin(min(1, tip) * math.pi / 2)
        r = radius + flare * (t - 0.5) ** 2 * 4
        w = half * tip
        drop = skirt * tip
        shape = [(-w, -drop), (-w * 0.985, -drop * 0.45), (-w * 0.82, 0.3), (-w * 0.45, 1.5), (0, 2.0),
                 (w * 0.45, 1.5), (w * 0.82, 0.3), (w * 0.985, -drop * 0.45), (w, -drop)]
        outer.append([polar(center, r + dr, angle, s) for s, dr in shape])
        inner.append([polar(center, r + dr - 0.9, angle, s * 0.93) for s, dr in shape])
    bm = new_mesh()
    rings = [[bm.verts.new(p) for p in (*a, *reversed(b))] for a, b in zip(outer, inner)]
    for a, b in zip(rings, rings[1:]):
        n = len(a)
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    for ring in (rings[0], rings[-1]):
        n = len(ring) // 2
        for i in range(n - 1):
            bm.faces.new((ring[i], ring[i + 1], ring[-2 - i], ring[-1 - i]))
    fix_normals(bm)
    kit.emit(part, slot, bm)


# --- Bodywork -----------------------------------------------------------------------------------

def bodywork(kit):
    sides = ((LEFT, 0), (RIGHT, 1))
    drawn = {}

    def add(parts, slot, bm, pins=(), radius=3.3):
        for side, i in sides:
            shape = sided(bm, side)
            kit.emit(parts[i], slot, shape)
            drawn[(parts[i], slot)] = shape
            for px, py in pins:
                collar, core = pin(shape, *sheet(px, py), side, radius)
                kit.emit(parts[i], "absBlack", collar)
                kit.emit(parts[i], "steel", core)

    # Main side fairing: the long red blade, its white inlay and the lower plate behind it.
    add(("p-007", "p-008"), "absRed", panel(
        [(746, 512, 44.2), (922, 378, 44.0), (1000, 383, 42.5), (1012, 398, 42.0), (842, 594, 43.0), (738, 560, 43.2), (708, 532, 43.0), (706, 516, 43.0)],
        ridge=[(768, 528, 46.6), (958, 392, 46.2)], creases=[(8, 9), (8, 0), (9, 1), (9, 3), (8, 5), (8, 4)], thickness=1.8, bevel=0.55),
        pins=((722, 521), (993, 399)), radius=2.3)
    add(("p-007", "p-008"), "absWhite", panel(
        [(712, 509, 43.4), (884, 377, 43.4), (918, 376, 44.6), (741, 511, 44.8)], thickness=1.8, bevel=0.4))
    add(("p-007", "p-008"), "absRed", panel(
        [(698, 606, 41.0), (740, 564, 41.4), (842, 598, 41.4), (902, 530, 40.6), (909, 548, 40.2), (770, 666, 40.6)],
        ridge=[(772, 606, 42.8)], creases=[(6, 0), (6, 2), (6, 5)], thickness=1.6))

    # Lower front wing: red blade with a blue intake nose.
    add(("p-015", "p-016"), "absRed", panel(
        [(585, 630, 43.4), (652, 578, 43.8), (756, 688, 42.6), (677, 731, 41.6)],
        ridge=[(628, 622, 45.8), (716, 706, 44.6)], creases=[(4, 5), (4, 0), (4, 1), (5, 2), (5, 3)], thickness=1.8, bevel=0.55),
        pins=((646, 654),), radius=2.0)
    add(("p-015", "p-016"), "absBlue", panel(
        [(560, 608, 41.0), (607, 550, 41.4), (648, 574, 43.6), (581, 627, 43.2)],
        ridge=[(608, 590, 44.8)], creases=[(4, 0), (4, 1), (4, 2), (4, 3)], thickness=1.8))

    # Belly pan: black keel under a red blade.
    keel = panel(
        [(568, 752, 30.0), (650, 712, 38.5), (676, 734, 40.2), (754, 692, 41.2), (868, 784, 34.0), (690, 785, 33.0), (592, 780, 27.0)],
        ridge=[(664, 762, 39.6)], creases=[(7, 0), (7, 2), (7, 4), (7, 5)], thickness=1.6)
    add(("p-388", "p-389"), "absBlack", keel)
    add(("p-388", "p-389"), "absRed", panel(
        [(759, 688, 42.0), (771, 685, 42.0), (879, 769, 36.0), (873, 785, 35.2)], thickness=1.8, bevel=0.4))
    for side, i in sides:
        part = ("p-388", "p-389")[i]
        for text, slot, dx in (("40", "absWhite", -3.4), ("0", "absRed", 3.7)):
            mark = text_mesh(text, 8.6, shear=0.32)
            x, v = sheet(738, 744)
            kit.emit(part, slot, decal(mark, drawn[(part, "absBlack")], (x + dx * side, v), math.radians(3 * side), side))

    # Small lower plate and the silver bracket under the blade.
    add(("p-007", "p-008"), "absRed", panel(
        [(794, 682, 37.0), (938, 664, 36.0), (952, 676, 35.5), (926, 716, 35.0), (826, 719, 36.0)],
        ridge=[(850, 690, 38.4)], creases=[(5, 0), (5, 1), (5, 3), (5, 4)], thickness=1.6))
    add(("p-003", "p-004"), "absLightGrey", panel(
        [(796, 650, 43.6), (908, 546, 43.8), (958, 598, 42.4), (955, 614, 42.0), (872, 676, 42.4), (802, 668, 43.2)],
        ridge=[(846, 640, 45.4), (922, 580, 45.4)], creases=[(6, 7), (6, 0), (6, 5), (7, 1), (7, 2)], thickness=1.8),
        pins=((906, 575), (856, 624)), radius=2.7)

    # Tank: two red side panels, white and blue rear stripes, a white shoulder and the black cap.
    front = panel(
        [(580, 328, 22.5), (643, 231, 19.0), (822, 208, 18.0), (758, 311, 25.0), (621, 338, 23.5), (612, 362, 22.5)],
        ridge=[(650, 268, 25.8), (776, 262, 26.4)], creases=[(6, 7), (6, 0), (6, 1), (7, 2), (7, 3), (6, 4)], thickness=1.7, bevel=0.55)
    add(("p-146", "p-145"), "absRed", front, pins=((697, 239),), radius=3.4)
    add(("p-148", "p-147"), "absRed", panel(
        [(825, 208, 18.0), (886, 193, 17.0), (961, 290, 23.0), (761, 311, 25.0)],
        ridge=[(782, 261, 26.4), (906, 246, 24.4)], creases=[(4, 5), (4, 0), (4, 3), (5, 1), (5, 2)], thickness=1.7, bevel=0.55),
        pins=((830, 224),), radius=3.4)
    add(("p-148", "p-147"), "absBlue", panel([(890, 194, 17.2), (906, 204, 17.0), (978, 264, 20.6), (977, 283, 21.6), (965, 288, 22.6)], thickness=1.6, bevel=0.3))
    add(("p-148", "p-147"), "absWhite", panel([(888, 184, 14.6), (912, 188, 14.0), (968, 238, 17.4), (978, 260, 19.8), (909, 202, 16.4)], thickness=1.6, bevel=0.3))
    add(("p-192", "p-193"), "absRed", panel(
        [(916, 190, 12.6), (940, 200, 12.6), (985, 262, 17.0), (1007, 298, 18.0), (996, 322, 18.8), (980, 288, 20.6), (977, 262, 19.0), (960, 240, 16.6), (912, 200, 13.2)], thickness=1.6, bevel=0.35))
    for side, i in sides:
        part = ("p-148", "p-147")[i]
        x, v = sheet(866, 276)
        mark = text_mesh("400", 8.0, shear=0.32)
        kit.emit(part, "absWhite", decal(mark, drawn[(part, "absRed")], (x, v), 0, side))

    # White shoulder and the padded cap share one part across the tank.
    stations = [(640, 226, 207, 15.0), (672, 212, 186, 17.0), (760, 202, 172, 17.6), (842, 193, 168, 17.0), (884, 190, 171, 16.0), (930, 222, 190, 16.6), (968, 262, 224, 17.0), (1000, 312, 268, 15.0), (1012, 330, 306, 12.0)]
    rings = []
    for px, base, top, half in stations:
        x, low = sheet(px, base)
        high = sheet(px, top)[1]
        rings.append([(x, low - 1.5, half), (x, low + (high - low) * 0.5, half * 0.92), (x, high - 0.6, half * 0.62), (x, high, half * 0.3),
                      (x, high, -half * 0.3), (x, high - 0.6, -half * 0.62), (x, low + (high - low) * 0.5, -half * 0.92), (x, low - 1.5, -half)])
    kit.emit("p-398", "absBlack", loft(rings, 0.6))
    for side in (LEFT, RIGHT):
        strip = panel([(650, 229, 20.6), (668, 209, 20.2), (846, 187, 20.2), (882, 186, 18.0), (884, 191, 18.4), (828, 204, 20.4)], thickness=1.4, bevel=0.35)
        kit.emit("p-398", "absWhite", sided(strip, side))
    x, v = sheet(716, 176)
    kit.emit("p-399", "aluminium", lathe(
        [(0, 1.5), (3.6, 1.5), (3.9, 1.2), (4.6, 1.2), (4.8, 2.0), (6.6, 2.0), (7.0, 1.5), (7.0, -1.5)], (x, v, 0), (-0.12, 1, 0), 48))
    for i in range(6):
        t = math.radians(60 * i)
        kit.emit("p-399", "absBlack", lathe([(0, 2.25), (0.45, 2.25), (0.6, 2.0)], (x + 5.7 * math.cos(t), v, 5.7 * math.sin(t)), (-0.12, 1, 0), 6))

    # White rail under the tank, running back to the seat.
    add(("p-390", "p-391"), "absWhite", panel(
        [(622, 346, 25.5), (944, 301, 25.0), (953, 318, 25.4), (999, 372, 27.0), (986, 382, 27.6), (916, 376, 28.4), (836, 340, 28.0), (652, 378, 26.8)],
        ridge=[(664, 360, 28.4), (850, 324, 28.8), (930, 344, 29.2)], creases=[(8, 9), (9, 10), (8, 0), (8, 7), (9, 6), (10, 3), (10, 2)], thickness=1.7),
        pins=((936, 312),), radius=1.6)

    # Rear side blades under the seat.
    add(("p-258", "p-257"), "absRed", panel(
        [(972, 452, 26.0), (1002, 437, 27.0), (1110, 408, 26.5), (1216, 382, 20.0), (1240, 400, 18.0), (1234, 412, 18.0), (1130, 475, 22.0), (984, 476, 25.0)],
        ridge=[(1012, 456, 28.4), (1140, 428, 27.2)], creases=[(8, 9), (8, 0), (8, 1), (8, 7), (9, 6), (9, 4), (9, 2)], thickness=1.7),
        pins=((990, 457), (1115, 451)), radius=2.5)
    add(("p-258", "p-257"), "absBlue", panel(
        [(1000, 434, 26.8), (1018, 392, 25.0), (1086, 388, 24.0), (1110, 404, 26.2)], ridge=[(1040, 412, 28.0)], creases=[(4, 0), (4, 1), (4, 2), (4, 3)], thickness=1.6))

    # Tail cowl.
    add(("p-392", "p-393"), "absRed", panel(
        [(1204, 246, 25.0), (1226, 234, 25.6), (1266, 242, 26.6), (1424, 182, 19.0), (1456, 171, 15.0), (1448, 192, 16.0), (1306, 236, 27.0), (1272, 314, 26.6), (1240, 318, 25.6), (1262, 270, 26.2)],
        ridge=[(1284, 258, 28.4)], creases=[(10, 2), (10, 6), (10, 7), (10, 9)], thickness=1.6))
    add(("p-392", "p-393"), "absWhite", panel(
        [(1310, 236, 27.0), (1446, 194, 16.2), (1440, 220, 16.8), (1376, 272, 22.4), (1310, 312, 25.8), (1354, 246, 25.0), (1326, 247, 26.6)], thickness=1.5, bevel=0.35))
    add(("p-392", "p-393"), "absBlue", panel([(1276, 313, 26.8), (1324, 250, 27.0), (1350, 249, 25.4), (1306, 310, 26.0)], thickness=1.5, bevel=0.35))

    # Nose cowl.
    add(("p-054", "p-064"), "absRed", panel(
        [(279, 273, 5.0), (300, 234, 3.0), (330, 222, 11.0), (432, 152, 25.0), (452, 146, 26.4), (463, 171, 28.0), (400, 214, 24.0), (291, 277, 14.0)],
        ridge=[(345, 226, 17.8), (440, 166, 28.4)], creases=[(8, 9), (8, 0), (8, 2), (8, 7), (9, 4), (9, 5)], thickness=1.5))
    kit.emit("p-054", "absRed", bridge_nose())


def bridge_nose():
    """Closes the gap between the two halves of the nose cowl."""
    a, b = sheet(279, 273), sheet(300, 234)
    rings = []
    for s, back in ((-5.4, 0.35), (-2.6, -0.5), (0, -0.8), (2.6, -0.5), (5.4, 0.35)):
        rings.append([(a[0] + back, a[1], s), (b[0] + back, b[1], s * 0.62), (b[0] + back + 1.4, b[1] - 0.6, s * 0.62), (a[0] + back + 1.5, a[1] - 0.5, s)])
    return loft(rings)


def windscreen(kit):
    base_c, base_e = sheet(302, 236), sheet(436, 158)
    top_c, top_e = sheet(497, 22), sheet(526, 74)
    rows, columns = 14, 20
    outer, inner = [], []
    for i in range(rows + 1):
        t = i / rows
        # The centre line bows forward a little, like blown acrylic.
        bow = 3.0 * math.sin(math.pi * t)
        cx = base_c[0] + (top_c[0] - base_c[0]) * t - bow * 0.75
        cv = base_c[1] + (top_c[1] - base_c[1]) * t + bow * 0.65
        ex = base_e[0] + (top_e[0] - base_e[0]) * t
        ev = base_e[1] + (top_e[1] - base_e[1]) * t
        half = 26.0 + (12.5 - 26.0) * t ** 1.25
        rounding = 1 - max(0, t - 0.86) * 2.2
        row_o, row_i = [], []
        for j in range(columns + 1):
            u = -1 + 2 * j / columns
            k = abs(u) ** 1.9
            p = Vector((cx + (ex - cx) * k, cv + (ev - cv) * k - (1 - rounding) * 6 * u * u, half * u * (1 if t < 0.86 else rounding ** 0.3)))
            row_o.append(p)
            row_i.append(p + Vector((0.72, -0.52, 0)))
        outer.append(row_o)
        inner.append(row_i)
    bm = new_mesh()
    vo = [[bm.verts.new(p) for p in row] for row in outer]
    vi = [[bm.verts.new(p) for p in row] for row in inner]
    for i in range(rows):
        for j in range(columns):
            bm.faces.new((vo[i][j], vo[i][j + 1], vo[i + 1][j + 1], vo[i + 1][j]))
            bm.faces.new((vi[i][j], vi[i + 1][j], vi[i + 1][j + 1], vi[i][j + 1]))
    border = [(0, j) for j in range(columns)] + [(i, columns) for i in range(rows)]
    border += [(rows, j) for j in range(columns, 0, -1)] + [(i, 0) for i in range(rows, 0, -1)]
    for a, b in zip(border, border[1:] + border[:1]):
        bm.faces.new((vo[a[0]][a[1]], vi[a[0]][a[1]], vi[b[0]][b[1]], vo[b[0]][b[1]]))
    kit.emit("p-028", "glass", fix_normals(bm))
    # Mount: a black foot along the screen's base with four screws.
    foot = [p + Vector((1.2, -1.0, 0)) for p in inner[0]]
    kit.emit("p-029", "absBlack", tube([tuple(p) for p in foot], 1.5, 8, 0))
    for j in (2, 7, 13, 18):
        kit.emit("p-029", "steel", lathe([(0, 1.3), (0.8, 1.3), (1.1, 0.9), (1.1, -1.5)], outer[1][j], Vector((-0.75, 0.6, outer[1][j].z / 40)), 10))
    for side, part in ((LEFT, "p-024"), (RIGHT, "p-025")):
        kit.emit(part, "absBlack", tube([(-23, 141, 9 * side), (-19, 146, 10 * side), (-15, 151, 9 * side)], 1.1, 10, 4))
    # Dash behind the screen.
    right, up, out = (0, 0, 1), (0.62, 0.78, 0), (0.78, -0.62, 0)
    kit.emit("p-026", "absBlack", box((-16, 153, 0), (24, 13, 3.2), (right, up, out), 0.8))
    kit.emit("p-027", "lampWhite", box((-14.62, 151.92, 0), (15.0, 5.6, 0.4), (right, up, out), 0.1, 1))


def headlight(kit):
    """Angular twin headlight: black housing, chromed projectors, LED signature and a clear cover."""
    # Cross-sections at three depths, as (sheet x, v offset, half width) rows from chin to brow.
    chin_x, chin_v = sheet(292, 334)
    front = [(0.0, 0.0, 9.0), (-2.4, 4.6, 15.5), (-2.0, 9.5, 17.5), (1.6, 14.2, 15.0), (3.4, 16.4, 9.0)]
    def section(depth, scale):
        half = [(chin_x + depth + dx, chin_v + 1 + dv, w * scale) for dx, dv, w in front]
        return half + [(x, v, -w) for x, v, w in reversed(half)]
    kit.emit("p-365", "absBlack", loft([section(0, 1.0), section(5, 1.12), section(14, 1.05), section(19, 0.7)], 0.7))
    for side in (LEFT, RIGHT):
        # Recessed reflector, projector lens and LED signature, all just ahead of the housing face.
        def face(y, z, out=0.0):
            t = y / 16.4
            return (chin_x - 2.4 * math.sin(math.pi * min(1, t * 1.05)) + 3.4 * max(0, t - 0.45) * 1.6 - out + abs(z) * 0.10, chin_v + 1 + y, z * side)
        outline = [(3.2, 1.6), (4.6, 13.6), (9.4, 15.6), (13.0, 13.2), (10.2, 2.0)]
        for (y0, z0), (y1, z1) in zip(outline, outline[1:] + outline[:1]):
            kit.emit("p-366", "lampWhite", tube([face(y0, z0, 0.55), face(y1, z1, 0.55)], 0.62, 8, 0))
        for y, z, r in ((7.2, 5.2, 2.5), (8.6, 10.6, 2.1)):
            x, v, s = face(y, z, 0.1)
            kit.emit("p-366", "steel", lathe([(0, 1.1), (r * 0.5, 0.9), (r * 0.82, 0.3), (r, 0.6), (r * 1.18, 0.6), (r * 1.25, -1.0)], (x, v, s), (-1, 0, 0), 24))
        cover = [(2.4, 0.9), (3.9, 14.6), (9.6, 16.6), (14.0, 14.0), (11.0, 1.2)]
        bm = new_mesh()
        a = [bm.verts.new(face(y, z, 1.7)) for y, z in cover]
        b = [bm.verts.new(face(y, z, 0.2)) for y, z in cover]
        bm.faces.new(a)
        bm.faces.new(list(reversed(b)))
        for i in range(5):
            j = (i + 1) % 5
            bm.faces.new((a[i], b[i], b[j], a[j]))
        kit.emit("p-366", "glass", bevel_edges(fix_normals(bm), 0.35))


def indicators(kit):
    spots = (("p-367", (372, 362), LEFT, 15, -1), ("p-368", (372, 362), RIGHT, 15, -1),
             ("p-369", (1452, 284), LEFT, 9, 1), ("p-370", (1452, 284), RIGHT, 9, 1))
    for part, at, side, root, facing in spots:
        x, v = sheet(*at)
        tip = root + 9
        kit.emit(part, "absBlack", tube([(x, v, (root - 7) * side), (x, v, tip * side)], 1.25, 10, 0))
        def body(scale, start, end, dome):
            rings = []
            for k, grow in ((start, 0.72), (start + (end - start) * 0.35, 1.0), (start + (end - start) * 0.8, 0.94), (end, dome)):
                rings.append([(x + facing * k, v + dv * scale * grow, (tip + ds * scale * grow) * side)
                              for dv, ds in ((-2.1, -3.4), (-2.5, 0), (-2.0, 4.6), (0, 6.2), (2.0, 4.6), (2.5, 0), (2.1, -3.4), (0, -4.2))])
            return loft(rings, 0.25)
        kit.emit(part, "absBlack", body(1.0, -4.5, 0.6, 0.98))
        kit.emit(part, "lampAmber", body(0.95, 0.4, 5.2, 0.55))


def tail(kit):
    x, v = sheet(1452, 214)
    rings = [[(x + dx, v + dv, w * k) for dv, k in ((-3.2, -0.8), (-1.6, -1), (1.8, -1), (3.0, -0.7), (3.0, 0.7), (1.8, 1), (-1.6, 1), (-3.2, 0.8))]
             for dx, w in ((-7, 9.0), (0, 8.6), (3.5, 6.4))]
    kit.emit("p-387", "lampRed", loft(rings, 0.5))
    # Plate holder: stay, plate and its lamp.
    a, b = sheet(1408, 262), sheet(1470, 318)
    kit.emit("p-386", "absBlack", loft([[(a[0] - 8, a[1], w), (a[0] + 2, a[1] + 3, w), (b[0] + 1, b[1] + 1, w * 0.8), (b[0] - 4, b[1] - 3, w * 0.8)] for w in (-5.5, 5.5)], 0.6))
    top, low = Vector((*sheet(1446, 312), 0)), Vector((*sheet(1536, 394), 0))
    down = (low - top).normalized()
    out = Vector((-down.y, down.x, 0))
    middle = (top + low) / 2
    kit.emit("p-386", "absBlack", box(middle, (21, (low - top).length, 1.4), ((0, 0, 1), down, out), 0.4))
    kit.emit("p-386", "absWhite", box(middle + out * 0.9 + down * 1.2, (18.5, 12.5, 0.5), ((0, 0, 1), down, out), 0.15))
    mark = text_mesh("400", 8.4)
    for vert in mark.verts:
        vert.co = middle + out * 1.22 + down * (1.2 - vert.co.y) + Vector((0, 0, -vert.co.x))
    kit.emit("p-386", "absBlack", mark)


def seats(kit):
    def cushion(part, stations, power, seam):
        rings = []
        controls = [Vector((*sheet(px, top), half)) for px, top, _, half in stations]
        lows = [Vector((*sheet(px, bottom), 0)) for px, _, bottom, _ in stations]
        for hi, lo in zip(smooth_path(controls, 5), smooth_path(lows, 5)):
            rings.append(rounded_ring(hi.x, lo.y, hi.y, hi.z, 28, power))
        kit.emit(part, "leather", loft(rings))
        # Red double stitching just inside the upper edge.
        for side in (LEFT, RIGHT):
            line = []
            for ring in rings[2:-2]:
                top = max(p[1] for p in ring)
                half = max(p[2] for p in ring)
                near = min(ring, key=lambda p: abs(p[2] * side - half * seam) + (0 if p[1] > (top - 4) else 50))
                line.append((near[0], near[1] + 0.06, near[2]))
            for a, b in zip(line, line[1:]):
                a, b = Vector(a), Vector(b)
                for k in range(3):
                    p, q = a.lerp(b, (k + 0.16) / 3), a.lerp(b, (k + 0.84) / 3)
                    kit.emit(part, "absRed", tube([p, q], 0.17, 5, 0))

    cushion("p-363", [(1000, 318, 344, 9), (1018, 306, 348, 13), (1075, 296, 352, 17), (1140, 293, 350, 21), (1196, 276, 338, 22), (1240, 262, 322, 21), (1262, 264, 312, 17)], 3.2, 0.82)
    cushion("p-364", [(1222, 212, 232, 13), (1236, 200, 238, 18), (1300, 190, 232, 19), (1370, 178, 212, 18), (1424, 170, 192, 14)], 3.6, 0.8)


def controls(kit):
    axis_in, axis_out = Vector((6.6, 123.4, 25.5)), Vector((23.0, 115.4, 50.5))
    for side, grip, lever in ((LEFT, "p-379", "p-381"), (RIGHT, "p-380", "p-382")):
        flip = Vector((1, 1, side))
        a, b = axis_in * flip, axis_out * flip
        along = (b - a).normalized()
        # Ribbed rubber grip, flange and bar end.
        profile = [(3.6, 7.2), (5.0, 7.4), (5.0, 8.4), (3.7, 8.6)]
        at = 9.0
        while at < 25.5:
            profile += [(3.75, at), (3.75, at + 0.62), (3.35, at + 0.72), (3.35, at + 1.0)]
            at += 1.12
        kit.emit(grip, "rubber", lathe([(0, 7.0), *profile, (3.6, 26.0), (0, 26.0)], a, along, 28))
        kit.emit(grip, "aluminium", lathe([(0, 26.0), (3.3, 26.0), (3.5, 27.0), (3.5, 29.0), (2.8, 30.0), (0, 30.0)], a, along, 28))
        kit.emit(grip, "absBlack", box(a + along * 3.4, (6.4, 7.8, 7.4), (along, Vector((0, 1, 0)), along.cross(Vector((0, 1, 0)))), 0.9))
        kit.emit(grip, "absRed", lathe([(0, 0.8), (0.9, 0.8), (1.0, 0.4), (1.0, -1)], a + along * 3.2 + Vector((1.2, 4.0, 0)), (0.3, 1, 0), 12))
        # Lever: forged aluminium blade ahead of the grip.
        front = Vector((-8.0, -1.0, 0))
        points = [a + along * 2 + front * 0.55, a + along * 7 + front * 0.95, a + along * 16 + front * 1.02, a + along * 23 + front * 0.8, a + along * 25.5 + front * 0.82]
        kit.emit(lever, "aluminium", tube(points, lambda t: 1.35 - 0.5 * math.sin(math.pi * t) + (0.35 if t > 0.94 else 0), 10, 6))
        kit.emit(lever, "absBlack", box(a + along * 1.6 + front * 0.42, (5.0, 4.0, 5.4), (along, Vector((0, 1, 0)), along.cross(Vector((0, 1, 0)))), 0.7))
    # Brake reservoir: amber fluid in a clear pot with a black cap.
    base = Vector((-3.0, 129.0, -27.0))
    up = Vector((-0.12, 1, 0)).normalized()
    kit.emit("p-383", "absBlack", tube([tuple(Vector((3.2, 122, -27))), tuple(base + up * 1)], 1.5, 10, 0))
    kit.emit("p-383", "lampAmber", lathe([(0, 1.2), (3.9, 1.2), (4.2, 1.6), (4.2, 7.0), (0, 7.0)], base, up, 28))
    kit.emit("p-383", "absBlack", lathe([(0, 0), (4.4, 0), (4.7, 0.4), (4.7, 1.3), (0, 1.3)], base, up, 28))
    kit.emit("p-383", "absBlack", lathe([(0, 7.0), (4.7, 7.0), (5.0, 7.4), (5.0, 9.6), (4.6, 10.1), (0, 10.1)], base, up, 28))


def front_end(kit):
    direction = Vector((0.4695, 0.8829, 0)).normalized()
    foot = Vector((*FRONT_AXLE, 0))
    for side, part, hose, s in ((LEFT, "p-394", "p-384", 17.0), (RIGHT, "p-395", "p-385", -17.0)):
        base = foot + Vector((0, 0, s))
        kit.emit(part, "gold", lathe(
            [(4.0, 63), (5.5, 63), (5.7, 63.4), (5.7, 66.5), (5.2, 67.4), (5.2, 101), (4.9, 101.6), (0, 101.6)], base, direction, 36))
        for at in (74, 95):
            kit.emit(part, "absBlack", lathe([(5.1, at), (6.4, at), (6.7, at + 0.4), (6.7, at + 4.6), (6.4, at + 5), (5.1, at + 5)], base, direction, 36, True))
        kit.emit(part, "absBlue", lathe([(0, 103.2), (2.2, 103.2), (2.5, 102.8), (2.5, 101.4)], base, direction, 6))
        grip = Vector((*polar(FRONT_AXLE, 23, 32)[:2], 10.0 * side))
        kit.emit(hose, "rubber", tube([
            grip, grip + Vector((5, 7, 3 * side)), base + direction * 48 + Vector((8.5, 0, 2 * side)), base + direction * 74 + Vector((8, 2, 0)),
            base + direction * 92 + Vector((4, 6, 4 * side)), Vector((-2, 124, 27 * side))], 0.95, 10, 9))
        for t in (grip, Vector((-2, 124, 27 * side))):
            kit.emit(hose, "steel", box(t, (3.2, 2.2, 2.2), bevel=0.4))

    fender(FRONT_AXLE, "p-358", "absRed", 22, 118, 56.4, 10.9, kit, 7.5)
    for side in (LEFT, RIGHT):
        outline = [polar(FRONT_AXLE, r, a)[:2] for r, a in ((57.5, 74), (57.8, 52), (50, 54), (40, 58), (30, 62), (29, 70), (39, 70), (49, 71))]
        kit.emit("p-359", "absBlack", plate(outline, [circle(*polar(FRONT_AXLE, 46, 63)[:2], 2.2, 14)], 11.6 * side, 1.3, 0.35))
        for r, a in ((54, 68), (54, 57), (33, 65)):
            x, v, _ = polar(FRONT_AXLE, r, a)
            kit.emit("p-359", "steel", lathe([(0, 1.0), (0.7, 1.0), (1.0, 0.7), (1.0, -0.3)], (x, v, 12.2 * side), (0, 0, side), 6))

    # Radiator core with fins, tanks and its guards.
    top, low = Vector((-13.0, 91.0, 0)), Vector((0.5, 66.5, 0))
    down = (low - top).normalized()
    out = Vector((down.y, -down.x, 0))  # forward, toward the wheel
    middle = (top + low) / 2
    height = (low - top).length
    across = Vector((0, 0, 1))
    kit.emit("p-371", "absBlack", box(middle, (45, height, 2.4), (across, down, out), 0.4))
    for i in range(17):
        at = middle + down * (height * (i / 16 - 0.5) * 0.9) + out * 1.5
        kit.emit("p-371", "absDarkGrey", box(at, (42, 0.55, 1.4), (across, down, out), 0))
    for i in range(29):
        at = middle + across * (41 * (i / 28 - 0.5)) + out * 1.25
        kit.emit("p-371", "steel", box(at, (0.28, height * 0.9, 0.7), (across, down, out), 0))
    for side, part in ((LEFT, "p-372"), (RIGHT, "p-373")):
        shape = panel([(480, 424, 22.6), (512, 420, 26.6), (588, 470, 27.6), (560, 526, 26.0), (500, 492, 23.4)],
                      ridge=[(534, 468, 29.0)], creases=[(5, 0), (5, 1), (5, 2), (5, 3), (5, 4)], thickness=1.4)
        shape = sided(shape, side)
        kit.emit(part, "absDarkGrey", shape)
        for px, py in ((506, 432), (574, 474), (556, 512)):
            collar, core = pin(shape, *sheet(px, py), side, 1.5)
            kit.emit(part, "absBlack", collar)
            kit.emit(part, "steel", core)


def exhaust(kit):
    for i, part in enumerate(("p-374", "p-375", "p-376", "p-377")):
        s = 14.4 - 9.6 * i
        end = 6.0 - 4.0 * i
        kit.emit(part, "bronze", tube([
            (14, 72, s * 1.2), (6.6, 68, s * 1.2), (3.6, 60, s * 1.2), (3.8, 49, s * 1.15), (7.5, 37, s), (17, 28.5, s * 0.9), (32, 25.5, end), (48, 25, end * 0.8)], 2.5, 18, 7))
        kit.emit(part, "steel", lathe([(2.5, 0), (3.6, 0), (3.8, 0.3), (3.8, 1.9), (3.6, 2.2), (2.5, 2.2)], (9.2, 69.4, s * 1.2), (0.87, 0.48, 0), 24, True))
    # Collector and the short under-engine silencer.
    kit.emit("p-378", "bronze", tube([(44, 25, 0), (56, 24.4, 3), (70, 24, 9), (81, 23.8, 14), (90, 24.4, 17)], lambda t: 5.6 - 1.9 * min(1, t * 2.2), 24, 7))
    axis = Vector((0.985, 0.17, 0.0))
    start = (86, 23.6, 16.5)
    kit.emit("p-378", "bronze", lathe(
        [(0, 0), (3.8, 0), (4.4, 0.8), (7.6, 7.5), (8.0, 8.8), (8.0, 25.0), (7.6, 26.2), (6.4, 27.4), (5.2, 27.6), (4.9, 26.6), (4.9, 21), (0, 21)], start, axis, 40))
    kit.emit("p-378", "steel", *[lathe([(7.95, a), (8.35, a), (8.45, a + 0.2), (8.45, a + 1.2), (8.35, a + 1.4), (7.95, a + 1.4)], start, axis, 40, True) for a in (9.6, 22.4)])


def rear_end(kit):
    fender(REAR_AXLE, "p-362", "absBlack", 62, 136, 57.4, 11.2, kit, 9.0, flare=1.5)
    for side in (LEFT, RIGHT):
        outline = [sheet(px, py) for px, py in ((1168, 566), (1206, 500), (1258, 474), (1296, 470), (1262, 520), (1206, 580))]
        kit.emit("p-362", "absBlack", plate(outline, [], 11.6 * side, 1.3, 0.4))
        for px, py in ((1262, 490), (1196, 552)):
            x, v = sheet(px, py)
            kit.emit("p-362", "steel", lathe([(0, 1.0), (0.8, 1.0), (1.1, 0.7), (1.1, -0.3)], (x, v, 12.2 * side), (0, 0, side), 6))
    disc(REAR_AXLE, "p-360", -9.6, kit, radius=17.5, inner=11.8, side=RIGHT)
    # Rear-set foot controls: a slotted alloy bracket with peg and heel guard.
    for side, part in ((LEFT, "p-396"), (RIGHT, "p-397")):
        outline = [sheet(px, py) for px, py in (
            (1030, 542), (1052, 545), (1066, 584), (1146, 570), (1157, 584), (1150, 596), (1086, 612), (1098, 646), (1084, 660), (1062, 652),
            (1080, 690), (1070, 706), (990, 682), (986, 664), (1016, 652), (962, 634), (962, 616), (984, 612), (1028, 628), (1040, 604))]
        holes = [circle(*sheet(px, py), r, 12) for px, py, r in ((1040, 560, 1.1), (1138, 582, 1.2), (1000, 672, 1.2), (1062, 690, 1.2), (974, 625, 1.6), (1050, 640, 1.7), (1056, 606, 1.4))]
        kit.emit(part, "aluminium", plate(outline, holes, 33.0 * side, 2.0, 0.4))
        x, v = sheet(1078, 634)
        kit.emit(part, "aluminium", lathe([(0, 0), (2.6, 0), (2.6, 1.6), (1.9, 2.2), (1.9, 3.4)], (x, v, 34 * side), (0, 0, side), 24))
        ridges = [(0, 3.2), (2.0, 3.2)]
        for i in range(9):
            ridges += [(2.2, 3.6 + i * 1.5), (2.2, 4.4 + i * 1.5), (1.85, 4.6 + i * 1.5), (1.85, 4.9 + i * 1.5)]
        kit.emit(part, "rubber", lathe([*ridges, (2.0, 17.4), (0, 17.4)], (x, v, 34 * side), (0, 0, side), 20))


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    kit = Kit()
    tyre(FRONT_AXLE, "p-182", kit)
    tyre(REAR_AXLE, "p-185", kit)
    rim(FRONT_AXLE, "p-183", kit)
    rim(REAR_AXLE, "p-186", kit)
    disc(FRONT_AXLE, "p-354", 9.2, kit, side=LEFT)
    disc(FRONT_AXLE, "p-355", -9.2, kit, side=RIGHT)
    caliper(FRONT_AXLE, "p-356", 14, 9.2, LEFT, kit)
    caliper(FRONT_AXLE, "p-357", 14, -9.2, RIGHT, kit)
    caliper(REAR_AXLE, "p-361", 128, -9.6, RIGHT, kit, scale=0.8)
    bodywork(kit)
    windscreen(kit)
    headlight(kit)
    indicators(kit)
    tail(kit)
    seats(kit)
    controls(kit)
    front_end(kit)
    exhaust(kit)
    rear_end(kit)
    report = kit.build()

    result = bpy.ops.export_scene.gltf(
        filepath=args.out, export_format="GLB", export_texcoords=False, export_materials="NONE", export_yup=True)
    if "FINISHED" not in result:
        raise RuntimeError("Detail GLB export did not finish")
    print(json.dumps({"details": len(report), "triangles": sum(report.values()), "largest": sorted(report.items(), key=lambda e: -e[1])[:12]}))


main()
