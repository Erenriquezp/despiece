import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { validateBytes } from 'gltf-validator';
import { TRIANGLE_LIMIT } from './allocate-triangles.mjs';
import { transformPoint, triangleCount } from './geometry.mjs';
import { documentMeshes } from './register-palette.mjs';
import { SLOT_IDS } from './transfer-slots.mjs';

export const GLB_LIMIT = 9_000_000;
export const COMBINED_LIMIT = 10_000_000;
export const HERO_VERTEX_ATTRIBUTES = ['COLOR_0', 'NORMAL', 'POSITION', '_PART'];
const PRIVATE_METADATA = /Objeto_|[A-Za-z]:[\\/]|Lego/i;
const schema = JSON.parse(readFileSync(new URL('../../hero/hero-parts.schema.json', import.meta.url), 'utf8'));
const schemaCheck = new Ajv2020({ strictTuples: false }).compile(schema);

export function validateCatalog(catalog) {
  if (!schemaCheck(catalog)) {
    const { instancePath, message } = schemaCheck.errors[0];
    throw new Error(`Invalid hero catalog at ${instancePath || '/'}: ${message}.`);
  }
  const systems = new Set();
  for (const { id } of catalog.systems) {
    if (systems.has(id)) throw new Error(`Duplicate hero system id: ${id}.`);
    systems.add(id);
  }
  const ids = new Set();
  for (const [index, part] of catalog.parts.entries()) {
    if (ids.has(part.id)) throw new Error(`Duplicate hero part id: ${part.id}.`);
    ids.add(part.id);
    if (part.index !== index) throw new Error(`Non-contiguous hero part index at ${part.id}.`);
    if (!systems.has(part.system)) throw new Error(`Undeclared hero system at ${part.id}.`);
    if (part.bounds.slice(0, 3).some((value, axis) => value > part.bounds[axis + 3])) {
      throw new Error(`Inverted assembled bounds at ${part.id}.`);
    }
    if (part.path.at(-1)[0] !== 1 || part.path.some(([time], i) => i > 0 && time <= part.path[i - 1][0])) {
      throw new Error(`Invalid hero path times at ${part.id}.`);
    }
  }
}

export function measureGeometry(document, partCount) {
  const counts = new Uint32Array(partCount);
  const bounds = Array.from({ length: partCount }, () => [
    Infinity,
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
    -Infinity,
  ]);
  const trianglesBySlot = {};
  const point = [0, 0, 0];
  const meshes = documentMeshes(document);
  if (!meshes.length || meshes.length > SLOT_IDS.length || meshes.length !== document.getRoot().listMeshes().length) {
    throw new Error(`Hero mesh budget/layout violated: ${meshes.length} slot nodes.`);
  }
  for (const { mesh, node, matrix } of meshes) {
    const { slot } = mesh.getExtras();
    if (
      !SLOT_IDS.includes(slot) ||
      Object.hasOwn(trianglesBySlot, slot) ||
      mesh.getName() !== `hero_${slot}` ||
      node.getName() !== mesh.getName()
    ) {
      throw new Error('Invalid or duplicate hero slot mesh.');
    }
    const [primitive, ...extra] = mesh.listPrimitives();
    if (!primitive || extra.length || primitive.listSemantics().sort().join() !== HERO_VERTEX_ATTRIBUTES.join()) {
      throw new Error(`Invalid hero vertex layout for ${slot}.`);
    }
    const parts = primitive.getAttribute('_PART');
    const positions = primitive.getAttribute('POSITION');
    const normals = primitive.getAttribute('NORMAL');
    const ao = primitive.getAttribute('COLOR_0');
    if (parts.getType() !== 'SCALAR' || parts.getComponentType() !== 5123 || parts.getNormalized()) {
      throw new Error(`Invalid _PART encoding for ${slot}.`);
    }
    if (positions.getComponentType() === 5126 || normals.getComponentType() === 5126) {
      throw new Error(`Hero positions and normals must be quantized for ${slot}.`);
    }
    if (ao.getComponentType() !== 5121 || !ao.getNormalized()) {
      throw new Error(`Hero COLOR_0 must use normalized unsigned bytes for ${slot}.`);
    }
    const partIds = parts.getArray();
    for (let i = 0; i < partIds.length; i++) {
      const part = bounds[partIds[i]];
      if (!part) throw new Error(`Out-of-range _PART value in ${slot}.`);
      transformPoint(matrix, positions.getElement(i, point));
      for (let axis = 0; axis < 3; axis++) {
        const rounded = Math.fround(point[axis]);
        part[axis] = Math.min(part[axis], point[axis], rounded);
        part[axis + 3] = Math.max(part[axis + 3], point[axis], rounded);
      }
    }
    const indices = primitive.getIndices()?.getArray();
    if (!indices) throw new Error(`Missing hero triangle indices for ${slot}.`);
    for (let i = 0; i < indices.length; i += 3) {
      const part = partIds[indices[i]];
      if (part === undefined || part !== partIds[indices[i + 1]] || part !== partIds[indices[i + 2]]) {
        throw new Error(`A triangle spans hero part indices in ${slot}.`);
      }
      counts[part]++;
    }
    trianglesBySlot[slot] = triangleCount(primitive);
  }
  if (counts.includes(0)) throw new Error(`Hero part ${counts.indexOf(0)} has no triangle.`);
  const triangles = counts.reduce((sum, count) => sum + count, 0);
  if (triangles > TRIANGLE_LIMIT) throw new Error(`Hero triangle budget exceeded: ${triangles} > ${TRIANGLE_LIMIT}.`);
  return { triangles, trianglesBySlot, meshCount: meshes.length, bounds };
}

export async function validateHero(glb, json, io, geometry) {
  if (glb.length + json.length > COMBINED_LIMIT) throw new Error('Hero combined size budget exceeded.');
  const catalog = JSON.parse(json);
  validateCatalog(catalog);
  const { json: metadata } = await io.binaryToJSON(glb);
  if (PRIVATE_METADATA.test(json.toString()) || PRIVATE_METADATA.test(JSON.stringify(metadata))) {
    throw new Error('Private source metadata found in hero outputs.');
  }
  const { issues, validatorVersion } = await validateBytes(glb, { maxIssues: 25 });
  if (issues.numErrors) {
    throw new Error(
      `Hero glTF validation reported ${issues.numErrors} errors: ${issues.messages
        .filter(issue => issue.severity === 0)
        .map(issue => `${issue.code} (${issue.pointer ?? '/'})`)
        .join(', ')}.`,
    );
  }
  const measured = geometry ?? measureGeometry(await io.readBinary(glb), catalog.parts.length);
  const slots = Object.keys(measured.trianglesBySlot);
  if (slots.length !== catalog.slots.length || slots.some(slot => !catalog.slots.includes(slot))) {
    throw new Error('Hero catalog slots do not match the GLB.');
  }
  for (const [index, { bounds }] of catalog.parts.entries()) {
    if (measured.bounds[index].some((value, axis) => (axis < 3 ? value < bounds[axis] : value > bounds[axis]))) {
      throw new Error(`Packed geometry lies outside hero catalog bounds at index ${index}.`);
    }
  }
  return { ...measured, validatorVersion };
}
