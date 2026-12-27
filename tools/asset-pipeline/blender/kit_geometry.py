"""Small modelling kit for the detail parts (detail_parts.py).

Everything is authored in the bike's own frame, in millimetres: x toward the rear, v up, s to the
bike's left, with s = 0 on the wheels' mid plane. The assembled bike leans on its side stand, so
`Kit.emit` rotates each finished mesh into the hero frame (metres) at the very end.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt, tessellate_polygon

# Measured on the reference wheels (both agree within 0.02 degrees and 0.1 mm).
LEAN = math.radians(9.72)
MID_PLANE = 44.07
FRONT_AXLE = (-52.9, 36.2)
REAR_AXLE = (174.1, 36.55)

# Side outlines are drawn on an elevation sheet: 4.89 units per millimetre, y down.
SHEET_SCALE = 4.89
SHEET_ORIGIN = (325.0, 690.0)


def sheet(px, py):
    """Elevation-sheet point to (x, v) in millimetres."""
    return (
        (px - SHEET_ORIGIN[0]) / SHEET_SCALE + FRONT_AXLE[0],
        FRONT_AXLE[1] - (py - SHEET_ORIGIN[1]) / SHEET_SCALE,
    )


def new_mesh():
    return bmesh.new()


def fix_normals(bm):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def mirror(bm):
    """Mirrored copy across the mid plane."""
    copy = bm.copy()
    for vert in copy.verts:
        vert.co.z = -vert.co.z
    bmesh.ops.reverse_faces(copy, faces=copy.faces)
    return copy


def bevel_edges(bm, width, segments=2, angle=22.0):
    """Round every edge sharper than `angle`, which is what makes moulded plastic catch the light."""
    limit = math.radians(angle)
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > limit]
    if edges and width > 0:
        bmesh.ops.bevel(
            bm, geom=edges, offset=width, offset_type="OFFSET", segments=segments, profile=0.6,
            affect="EDGES", clamp_overlap=True,
        )
    return bm


def triangulated(points, edges=(), outline_count=None):
    """Constrained triangulation of 2D points; faces outside the outline are dropped."""
    count = outline_count or len(points)
    outline = [(i, (i + 1) % count) for i in range(count)]
    flat = [Vector(p[:2]) for p in points]
    kept = []
    for edge in edges:  # a crease that would leave the outline is dropped; Delaunay fills in
        if not any(crosses(flat, edge, other) for other in (*outline, *kept)):
            kept.append(edge)
    edges = kept
    verts, _, faces, origin, _, _ = delaunay_2d_cdt(
        [Vector(p[:2]) for p in points], outline + list(edges), [], 0, 1e-6)
    polygon = [Vector(p[:2]) for p in points[:count]]
    keep = [f for f in faces if inside(sum((verts[i] for i in f), Vector((0, 0))) / len(f), polygon)]
    if any(len(o) == 0 for o in origin):
        raise RuntimeError("Panel creases cross: every crossing needs its own vertex")
    return [[origin[i][0] for i in face] for face in keep]


def crosses(points, first, second):
    if set(first) & set(second):
        return False
    a, b, c, d = (points[i] for i in (*first, *second))
    turn = lambda p, q, r: (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
    return turn(a, b, c) * turn(a, b, d) < 0 and turn(c, d, a) * turn(c, d, b) < 0


def inside(point, polygon):
    hit = False
    for i, a in enumerate(polygon):
        b = polygon[i - 1]
        if (a.y > point.y) != (b.y > point.y):
            if point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x:
                hit = not hit
    return hit


def panel(outline, ridge=(), creases=(), thickness=1.6, bevel=0.45, segments=2):
    """Faceted moulded panel. Points are (sheet x, sheet y, s); ridge points and creases add facets."""
    points = [(*sheet(px, py), s) for px, py, s in (*outline, *ridge)]
    count = len(outline)
    faces = triangulated(points, creases, count)
    bm = new_mesh()
    front = [bm.verts.new((x, v, s)) for x, v, s in points]
    back = [bm.verts.new((x, v, s - thickness)) for x, v, s in points]
    for face in faces:
        bm.faces.new([front[i] for i in face])
        bm.faces.new([back[i] for i in reversed(face)])
    for i in range(count):
        j = (i + 1) % count
        bm.faces.new((front[i], back[i], back[j], front[j]))
    fix_normals(bm)
    return bevel_edges(bm, bevel, segments)


def frame_for(axis):
    axis = Vector(axis).normalized()
    helper = Vector((0, 1, 0)) if abs(axis.y) < 0.9 else Vector((1, 0, 0))
    side = helper.cross(axis).normalized()
    return side, axis.cross(side), axis


def lathe(profile, origin, axis=(0, 0, 1), segments=48, closed=False):
    """Revolve (radius, along-axis) points; radius 0 closes on the axis."""
    side, up, axis = frame_for(axis)
    origin = Vector(origin)
    bm = new_mesh()
    rings = []
    for radius, along in profile:
        if radius <= 1e-6:
            rings.append([bm.verts.new(origin + axis * along)])
        else:
            rings.append([
                bm.verts.new(origin + axis * along + (side * math.cos(t) + up * math.sin(t)) * radius)
                for t in (2 * math.pi * i / segments for i in range(segments))
            ])
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pairs:
        for i in range(segments):
            j = (i + 1) % segments
            quad = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            unique = list(dict.fromkeys(quad))
            if len(unique) > 2:
                bm.faces.new(unique)
    return fix_normals(bm)


def smooth_path(points, steps=8):
    """Catmull-Rom through the control points."""
    pts = [Vector(p) for p in points]
    pts = [pts[0] * 2 - pts[1], *pts, pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1:i + 3]
        for k in range(steps):
            t = k / steps
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return [*out, pts[-2]]


def tube(points, radius, segments=12, steps=8, caps=True):
    """Round tube along a smooth path; radius may be a function of the 0-1 position."""
    path = smooth_path(points, steps) if steps else [Vector(p) for p in points]
    radius_at = radius if callable(radius) else (lambda _t: radius)
    bm = new_mesh()
    rings = []
    side = None
    for i, point in enumerate(path):
        tangent = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = frame_for(tangent)[0] if side is None else (side - tangent * side.dot(tangent)).normalized()
        up = tangent.cross(side)
        r = radius_at(i / (len(path) - 1))
        rings.append([
            bm.verts.new(point + (side * math.cos(t) + up * math.sin(t)) * r)
            for t in (2 * math.pi * k / segments for k in range(segments))
        ])
    skin(bm, rings, caps)
    return fix_normals(bm)


def skin(bm, rings, caps=True):
    for a, b in zip(rings, rings[1:]):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if caps:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])


def loft(sections, bevel=0.0):
    """Skin closed rings of (x, v, s) points with equal counts."""
    bm = new_mesh()
    skin(bm, [[bm.verts.new(p) for p in ring] for ring in sections])
    fix_normals(bm)
    return bevel_edges(bm, bevel) if bevel else bm


def rounded_ring(x, bottom, top, half, count=24, power=3.0):
    """Superellipse cross-section at a given x, for upholstered shapes."""
    ring = []
    for i in range(count):
        t = 2 * math.pi * i / count
        c, s = math.cos(t), math.sin(t)
        ring.append((
            x,
            (top + bottom) / 2 + (top - bottom) / 2 * math.copysign(abs(s) ** (2 / power), s),
            half * math.copysign(abs(c) ** (2 / power), c),
        ))
    return ring


def plate(outline, holes, center, thickness, bevel=0.2, normal=1):
    """Flat plate in the side plane with real holes: outline and holes are (x, v) loops."""
    loops = [[Vector((x, v, 0)) for x, v in loop] for loop in (outline, *holes)]
    flat = [p for loop in loops for p in loop]
    bm = new_mesh()
    z0, z1 = center - thickness / 2, center + thickness / 2
    front = [bm.verts.new((p.x, p.y, z1)) for p in flat]
    back = [bm.verts.new((p.x, p.y, z0)) for p in flat]
    for a, b, c in tessellate_polygon(loops):
        if len({a, b, c}) == 3:
            bm.faces.new((front[a], front[b], front[c]))
            bm.faces.new((back[c], back[b], back[a]))
    start = 0
    for loop in loops:
        n = len(loop)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((front[start + i], back[start + i], back[start + j], front[start + j]))
        start += n
    fix_normals(bm)
    return bevel_edges(bm, bevel, 1, 60) if bevel else bm


def circle(cx, cv, radius, count=12, phase=0.0):
    return [
        (cx + radius * math.cos(phase + 2 * math.pi * i / count), cv + radius * math.sin(phase + 2 * math.pi * i / count))
        for i in range(count)
    ]


def box(center, size, axes=None, bevel=0.3, segments=2):
    """Box with optional (right, up, out) axes."""
    right, up, out = [Vector(a).normalized() for a in (axes or ((1, 0, 0), (0, 1, 0), (0, 0, 1)))]
    bm = new_mesh()
    bmesh.ops.create_cube(bm, size=1)
    for vert in bm.verts:
        c = vert.co
        vert.co = Vector(center) + right * c.x * size[0] + up * c.y * size[1] + out * c.z * size[2]
    fix_normals(bm)
    return bevel_edges(bm, bevel, segments)


def join(*parts):
    out = new_mesh()
    for bm in parts:
        mesh = bpy.data.meshes.new("join")
        bm.to_mesh(mesh)
        out.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)
    return out


def surface_hit(bm, x, v, side=1):
    """Outer surface point and normal of a panel at (x, v), looking from its own side."""
    tree = BVHTree.FromBMesh(bm)
    location, normal, _, _ = tree.ray_cast(Vector((x, v, 200 * side)), Vector((0, 0, -side)))
    if location is None:
        raise RuntimeError(f"No panel surface at x {x:.1f}, v {v:.1f}")
    if normal.z * side < 0:
        normal = -normal
    return location, normal


def text_mesh(text, size, extrude=0.0, shear=0.0, spacing=1.0):
    """Flat text as a bmesh in its own x/y plane, centred on the origin."""
    curve = bpy.data.curves.new("text", "FONT")
    curve.body = text
    curve.size = size
    curve.extrude = extrude
    curve.shear = shear
    curve.space_character = spacing
    curve.resolution_u = 3
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.offset = size * 0.018  # the built-in font is light; printed marks need more weight
    obj = bpy.data.objects.new("text", curve)
    bpy.context.collection.objects.link(obj)
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = new_mesh()
    bm.from_mesh(mesh)
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    bpy.data.meshes.remove(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    return bm


def decal(bm, target, center, angle=0.0, side=1, lift=0.07):
    """Lay flat text on a panel, reading left to right from the panel's own side."""
    tree = BVHTree.FromBMesh(target)
    turn = Matrix.Rotation(angle, 2)
    cx, cv = center
    for vert in bm.verts:
        p = turn @ Vector((vert.co.x, vert.co.y))
        x, v = cx + p.x * side, cv + p.y
        location, *_ = tree.ray_cast(Vector((x, v, 200 * side)), Vector((0, 0, -side)))
        if location is None:
            raise RuntimeError("A decal hangs over the edge of its panel")
        vert.co = location + Vector((0, 0, lift * side))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for face in bm.faces:
        if face.normal.z * side < 0:
            face.normal_flip()
    return bm


class Kit:
    """Collects finished meshes as `<part id>|<slot>` objects in the hero frame."""

    def __init__(self):
        self.pieces = {}

    def emit(self, part, slot, *meshes):
        self.pieces.setdefault((part, slot), []).extend(meshes)

    def build(self, sharp_angle=38.0):
        cos, sin = math.cos(LEAN), math.sin(LEAN)
        report = {}
        for (part, slot), meshes in self.pieces.items():
            bm = join(*meshes)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=bm.edges)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            for vert in bm.verts:
                x, v, lateral = vert.co.x, vert.co.y, vert.co.z + MID_PLANE
                y, z = v * cos - lateral * sin, v * sin + lateral * cos
                vert.co = Vector((x, -z, y)) / 1000  # glTF Y up to Blender Z up
            name = f"{part}|{slot}"
            mesh = bpy.data.meshes.new(name)
            bm.to_mesh(mesh)
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.collection.objects.link(obj)
            for polygon in mesh.polygons:
                polygon.use_smooth = True
            mesh.set_sharp_from_angle(angle=math.radians(sharp_angle))
            bpy.context.view_layer.objects.active = obj
            weighted = obj.modifiers.new("weighted", "WEIGHTED_NORMAL")
            weighted.keep_sharp = True
            bpy.ops.object.modifier_apply(modifier=weighted.name)
            report[name] = len(mesh.polygons)
        return report
