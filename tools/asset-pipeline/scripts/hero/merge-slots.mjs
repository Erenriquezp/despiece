import { Document } from '@gltf-transform/core';
import { heroIO } from './pack.mjs';
import { transformPoint, triangleCount } from './geometry.mjs';
import { documentMeshes } from './register-palette.mjs';
import { SLOT_IDS } from './transfer-slots.mjs';

export function defaultPartId(ordinal) {
  return `p-${String(ordinal).padStart(3, '0')}`;
}

function normalTransform(matrix, point) {
  const x = matrix.slice(0, 3);
  const y = matrix.slice(4, 7);
  const z = matrix.slice(8, 11);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const a = cross(y, z);
  const b = cross(z, x);
  const c = cross(x, y);
  const determinant = x[0] * a[0] + x[1] * a[1] + x[2] * a[2];
  if (!determinant) throw new Error('A hero mesh has a singular assembled transform.');
  const sign = Math.sign(determinant);
  return {
    reversed: sign < 0,
    apply(normal) {
      const [nx, ny, nz] = normal;
      for (let axis = 0; axis < 3; axis++) point[axis] = a[axis] * nx + b[axis] * ny + c[axis] * nz;
      const length = Math.hypot(...point);
      if (length === 0) return;
      for (let axis = 0; axis < 3; axis++) point[axis] *= sign / length;
    },
  };
}

function repairNormals(positions, normals, indices, missing) {
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i];
    const b = 3 * indices[i + 1];
    const c = 3 * indices[i + 2];
    if (!missing.has(a) && !missing.has(b) && !missing.has(c)) continue;
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];
    const face = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const offset of [a, b, c]) {
      if (missing.has(offset)) {
        for (let axis = 0; axis < 3; axis++) normals[offset + axis] += face[axis];
      }
    }
  }
  for (const offset of missing) {
    const length = Math.hypot(normals[offset], normals[offset + 1], normals[offset + 2]);
    if (length > 0) {
      for (let axis = 0; axis < 3; axis++) normals[offset + axis] /= length;
    } else {
      normals[offset + 2] = 1;
    }
  }
}

function combine(document, buffer, entries, withPart) {
  const colors = entries[0].primitive.getAttribute('COLOR_0');
  const colorType = colors?.getType();
  const colorSize = colors?.getElementSize() ?? 0;
  const vertexCount = entries.reduce((sum, { primitive }) => sum + primitive.getAttribute('POSITION').getCount(), 0);
  const indexCount = entries.reduce((sum, { primitive }) => sum + 3 * triangleCount(primitive), 0);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const ao = colorSize ? new Float32Array(vertexCount * colorSize) : null;
  const indices = vertexCount <= 65535 ? new Uint16Array(indexCount) : new Uint32Array(indexCount);
  const part = withPart ? new Uint16Array(vertexCount) : null;
  const point = [0, 0, 0];
  const color = [];
  const missing = new Set();
  let vertex = 0;
  let index = 0;
  for (const { primitive, matrix, partIndex } of entries) {
    const sourcePositions = primitive.getAttribute('POSITION');
    const sourceNormals = primitive.getAttribute('NORMAL');
    const sourceColors = primitive.getAttribute('COLOR_0');
    if (withPart && !sourceColors) throw new Error('Missing COLOR_0 in baked hero geometry.');
    if (sourceColors?.getType() !== colorType) throw new Error('Inconsistent COLOR_0 layout in hero geometry.');
    const normal = normalTransform(matrix, point);
    const count = sourcePositions.getCount();
    for (let i = 0; i < count; i++) {
      const offset = vertex + i;
      positions.set(transformPoint(matrix, sourcePositions.getElement(i, point)), offset * 3);
      if (sourceNormals) {
        normal.apply(sourceNormals.getElement(i, point));
        normals.set(point, offset * 3);
      }
      if (!sourceNormals || (!point[0] && !point[1] && !point[2])) missing.add(offset * 3);
      if (ao) ao.set(sourceColors.getElement(i, color), offset * colorSize);
    }
    if (part) part.fill(partIndex, vertex, vertex + count);
    const sourceIndices = primitive.getIndices()?.getArray();
    for (let i = 0; i < 3 * triangleCount(primitive); i += 3) {
      const b = i + (normal.reversed ? 2 : 1);
      const c = i + (normal.reversed ? 1 : 2);
      indices[index++] = vertex + (sourceIndices?.[i] ?? i);
      indices[index++] = vertex + (sourceIndices?.[b] ?? b);
      indices[index++] = vertex + (sourceIndices?.[c] ?? c);
    }
    vertex += count;
  }
  if (missing.size) repairNormals(positions, normals, indices, missing);
  const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const primitive = document
    .createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', positions))
    .setAttribute('NORMAL', accessor('VEC3', normals))
    .setIndices(accessor('SCALAR', indices));
  if (part) primitive.setAttribute('_PART', accessor('SCALAR', part));
  if (ao) primitive.setAttribute('COLOR_0', accessor(colorType, ao));
  return primitive;
}

export async function writeIntermediate(parts, slotsByMesh, file) {
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene();
  for (const part of parts) {
    const bySlot = new Map();
    const partId = part.id ?? defaultPartId(part.ordinal);
    for (const node of part.meshNodes) {
      const mesh = node.getMesh();
      const slot = slotsByMesh.get(mesh)?.slot;
      if (!SLOT_IDS.includes(slot)) throw new Error(`Missing a material slot for hero part ${partId}.`);
      if (!bySlot.has(slot)) bySlot.set(slot, []);
      for (const primitive of mesh.listPrimitives()) {
        bySlot.get(slot).push({ primitive, matrix: part.assembledWorld.get(node) });
      }
    }
    for (const { slot, primitive, matrix } of part.details ?? []) {
      if (!bySlot.has(slot)) bySlot.set(slot, []);
      bySlot.get(slot).push({ primitive, matrix });
    }
    for (const [slot, entries] of bySlot) {
      const name = `${partId}|${slot}`;
      const mesh = document.createMesh(name).addPrimitive(combine(document, buffer, entries, false));
      scene.addChild(
        document
          .createNode(name)
          .setExtras({ partIndex: part.ordinal - 1 })
          .setMesh(mesh),
      );
    }
  }
  return (await heroIO()).write(file, document);
}

export function mergeSlots(intermediate) {
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene();
  const entries = new Map(SLOT_IDS.map(slot => [slot, []]));
  const partIndices = new Map();
  const partIds = new Map();
  for (const { mesh, matrix, node } of documentMeshes(intermediate)) {
    const [id, slot, ...extra] = node.getName().split('|');
    const canonical = /^p-(\d+)$/.exec(id);
    const partIndex = node.getExtras().partIndex ?? (canonical ? Number(canonical[1]) - 1 : undefined);
    if (extra.length || !entries.has(slot) || !Number.isInteger(partIndex) || partIndex < 0 || partIndex >= 65535) {
      throw new Error('Invalid part id, index or material slot in the intermediate hero.');
    }
    if (
      (partIndices.has(id) && partIndices.get(id) !== partIndex) ||
      (partIds.has(partIndex) && partIds.get(partIndex) !== id)
    ) {
      throw new Error('Conflicting part ids or indices in the intermediate hero.');
    }
    partIndices.set(id, partIndex);
    partIds.set(partIndex, id);
    for (const primitive of mesh.listPrimitives()) entries.get(slot).push({ primitive, matrix, partIndex });
  }
  for (const [slot, sources] of entries) {
    if (!sources.length) continue;
    const name = `hero_${slot}`;
    const mesh = document
      .createMesh(name)
      .setExtras({ slot })
      .addPrimitive(combine(document, buffer, sources, true));
    scene.addChild(document.createNode(name).setMesh(mesh));
  }
  return document;
}
