import { partMeshes, transformPoint, triangleCount } from './geometry.mjs';
import { documentMeshes, registerPalette, vertexCloud } from './register-palette.mjs';
import { triangleGrid } from './triangle-grid.mjs';

const SOURCE_TO_SLOT = new Map([
  ['rojo', 'absRed'],
  ['gris claro', 'absLightGrey'],
  ['gris medio', 'absDarkGrey'],
  ['azul', 'absBlue'],
  ['grafito', 'absBlack'],
  ['goma negra', 'rubber'],
  ['metal', 'steel'],
  ['negro resorte', 'chain'],
]);
// Slots the palette export knows, then the finishes only curated and modelled parts use.
export const PALETTE_SLOTS = [...SOURCE_TO_SLOT.values()];
export const SLOT_IDS = [
  ...PALETTE_SLOTS,
  'absWhite',
  'gold',
  'aluminium',
  'bronze',
  'leather',
  'glass',
  'lampWhite',
  'lampAmber',
  'lampRed',
];

const ROOT_COLOURS = [
  [/\broj[ao]s?\b/i, 'absRed'],
  [/\bazul(?:es)?\b/i, 'absBlue'],
  [/\bgris(?:es)?[ _-]+(?:medio|oscuro)\b/i, 'absDarkGrey'],
  [/\bgris(?:es)?\b/i, 'absLightGrey'],
  [/\bnegr[ao]s?\b/i, 'absBlack'],
];

function paletteTriangles(document, registration) {
  const triangles = [];
  for (const { mesh, matrix } of documentMeshes(document)) {
    for (const primitive of mesh.listPrimitives()) {
      const material = primitive.getMaterial()?.getName().split('|').at(-1).trim().toLowerCase();
      const slot = SOURCE_TO_SLOT.get(material);
      if (!slot) throw new Error('The palette export contains an unrecognized material slot.');
      const count = triangleCount(primitive);
      const positions = primitive.getAttribute('POSITION');
      const vertices = Array.from({ length: positions.getCount() }, (_, i) =>
        transformPoint(registration, transformPoint(matrix, positions.getElement(i, []))),
      );
      const indices = primitive.getIndices()?.getArray();
      for (let i = 0; i < count * 3; i += 3) {
        triangles.push({
          slot,
          points: [
            vertices[indices?.[i] ?? i],
            vertices[indices?.[i + 1] ?? i + 1],
            vertices[indices?.[i + 2] ?? i + 2],
          ],
        });
      }
    }
  }
  return triangles;
}

export function transferSlots(sourceMeshes, paletteDocument, registration, { samples = 64 } = {}) {
  if (!Number.isSafeInteger(samples) || samples < 1)
    throw new Error('Palette transfer requires a positive sample count.');
  const nearestSlot = triangleGrid(paletteTriangles(paletteDocument, registration.matrix));
  const result = new Map();
  const point = [0, 0, 0];
  for (const { mesh, matrix, root } of sourceMeshes) {
    const positions = mesh.listPrimitives().map(primitive => primitive.getAttribute('POSITION'));
    const vertexCount = positions.reduce((sum, accessor) => sum + accessor.getCount(), 0);
    const count = Math.min(vertexCount, samples);
    const votes = new Map();
    let primitive = 0;
    let start = 0;
    for (let i = 0; i < count; i++) {
      const index = Math.floor(((i + 0.5) * vertexCount) / count);
      while (index >= start + positions[primitive].getCount()) start += positions[primitive++].getCount();
      const slot = nearestSlot(transformPoint(matrix, positions[primitive].getElement(index - start, point)));
      votes.set(slot, (votes.get(slot) ?? 0) + 1);
    }
    const [slot, votesForSlot] = [...votes].sort(
      (a, b) => b[1] - a[1] || SLOT_IDS.indexOf(a[0]) - SLOT_IDS.indexOf(b[0]),
    )[0];
    const confidence = votesForSlot / count;
    const colourSlot = confidence < 0.6 && ROOT_COLOURS.find(([word]) => word.test(root?.replaceAll('_', ' ')))?.[1];
    const assignment = { slot: colourSlot || slot, confidence, via: colourSlot ? 'name' : 'spatial' };
    const prior = result.get(mesh);
    if (prior && prior.slot !== assignment.slot)
      throw new Error('Instances of a source mesh voted for different material slots.');
    if (!prior || confidence < prior.confidence) result.set(mesh, assignment);
  }
  return result;
}

export function recoverPalette(parts, paletteDocument) {
  const meshes = partMeshes(parts);
  const source = vertexCloud(meshes, 0.0002);
  const palette = vertexCloud(documentMeshes(paletteDocument), 0.00035);
  const registration = registerPalette(source, palette);
  if (registration.rmsMetres > 0.001 || registration.inlierRatio < 0.7) {
    const error = new Error(
      `Palette registration failed: RMS ${(registration.rmsMetres * 1000).toFixed(3)} mm, inliers ${(registration.inlierRatio * 100).toFixed(1)}%.`,
    );
    error.registration = registration;
    throw error;
  }
  const slotsByMesh = transferSlots(meshes, paletteDocument, registration);
  const trianglesBySlot = Object.fromEntries(PALETTE_SLOTS.map(slot => [slot, 0]));
  const lowConfidence = [];
  let totalTriangles = 0;
  let lowConfidenceTriangles = 0;
  for (const { node, mesh, root } of meshes) {
    const assignment = slotsByMesh.get(mesh);
    const triangles = mesh.listPrimitives().reduce((sum, primitive) => sum + triangleCount(primitive), 0);
    totalTriangles += triangles;
    trianglesBySlot[assignment.slot] += triangles;
    if (assignment.confidence < 0.8) {
      lowConfidenceTriangles += triangles;
      lowConfidence.push({ node: node.getName(), mesh: mesh.getName(), root, triangles, ...assignment });
    }
  }
  return { registration, slotsByMesh, trianglesBySlot, totalTriangles, lowConfidenceTriangles, lowConfidence };
}
