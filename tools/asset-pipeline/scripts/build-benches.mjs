// Build apps/web/assets/runtime/bench-{rueda,transmision,suspension}.glb from the committed legacy
// bench GLBs and the hero (missions design §5): each bench triangle takes the material slot of the
// nearest hero triangle among the bench node's palette parts (BENCHES), primitives are split per
// slot under the unchanged node names, and Blender bakes vertex AO. The legacy files stay untouched.
// Inputs: the runtime assets only (no private sources). BLENDER_BIN overrides the Blender path.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
// Pure domain modules shared with the app (no DOM, no three).
import { BENCHES } from '../../../apps/web/src/domain/bench-crosswalk.js';
import { registerBench } from '../../../apps/web/src/domain/registration.js';
import { parseHeroCatalog } from '../../../apps/web/src/domain/hero-catalog.js';
import { blenderBakeArgs } from './blender-args.mjs';
import { upsertManifest } from './manifest.mjs';
import { transformPoint } from './hero/geometry.mjs';
import { triangleGrid } from './hero/triangle-grid.mjs';

const SLOT_TO_SOURCE = {
  absRed: 'rojo',
  absLightGrey: 'gris claro',
  absDarkGrey: 'gris medio',
  absBlue: 'azul',
  absBlack: 'grafito',
  rubber: 'goma negra',
  steel: 'metal',
  chain: 'negro resorte',
};
const SOURCES = { rueda: 'rueda_delantera.glb', transmision: 'transmision.glb', suspension: 'suspension.glb' };

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const appRoot = path.join(repoRoot, 'apps', 'web');
const runtime = path.join(appRoot, 'assets', 'runtime');
const manifestPath = path.join(runtime, 'manifest.json');
const blender = process.env.BLENDER_BIN ?? 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const bakeScript = fileURLToPath(new URL('../blender/bake_bench_ao.py', import.meta.url));

async function createIO() {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
}

/** World-space triangles of a primitive as [[x, y, z] × 3]. */
function trianglesOf(primitive, matrix) {
  const positions = primitive.getAttribute('POSITION');
  const indices = primitive.getIndices()?.getArray();
  const count = indices ? indices.length : positions.getCount();
  const vertex = i => transformPoint(matrix, positions.getElement(indices ? indices[i] : i, []), [0, 0, 0]);
  const triangles = [];
  for (let i = 0; i < count; i += 3) triangles.push([vertex(i), vertex(i + 1), vertex(i + 2)]);
  return triangles;
}

/** Hero triangles per part index, with their slot. */
function heroTriangles(heroDocument) {
  const byPart = new Map();
  for (const node of heroDocument.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const slot = /^hero_([A-Za-z]+)$/.exec(node.getName())?.[1];
    if (!slot) throw new Error(`Unexpected hero node ${node.getName()}`);
    const matrix = node.getWorldMatrix();
    for (const primitive of mesh.listPrimitives()) {
      const parts = primitive.getAttribute('_PART');
      const indices = primitive.getIndices()?.getArray();
      trianglesOf(primitive, matrix).forEach((points, t) => {
        const part = parts.getScalar(indices ? indices[t * 3] : t * 3);
        if (!byPart.has(part)) byPart.set(part, []);
        byPart.get(part).push({ slot, points });
      });
    }
  }
  return byPart;
}

const boxOf = triangles => {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const points of triangles)
    for (const point of points)
      for (let axis = 0; axis < 3; axis++) {
        box[axis] = Math.min(box[axis], point[axis]);
        box[axis + 3] = Math.max(box[axis + 3], point[axis]);
      }
  return box;
};

const unionBounds = (catalog, ids) =>
  ids.reduce(
    (box, id) => {
      const b = catalog.byId.get(id).bounds;
      return box.map((value, i) => (i < 3 ? Math.min(value, b[i]) : Math.max(value, b[i])));
    },
    [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity],
  );

/** Split one bench document's primitives by palette slot into a fresh document (no source extras). */
function paletteBench(id, source, catalog, heroByPart) {
  const crosswalk = BENCHES[id];
  const nodes = source
    .getRoot()
    .listNodes()
    .filter(node => node.getMesh());
  const world = new Map(nodes.map(node => [node.getName(), node.getWorldMatrix()]));
  const pairs = Object.entries(crosswalk.fit).map(([name, ids]) => {
    const node = nodes.find(candidate => candidate.getName() === name);
    if (!node) throw new Error(`${id}: bench node ${name} not found`);
    const triangles = node
      .getMesh()
      .listPrimitives()
      .flatMap(primitive => trianglesOf(primitive, world.get(name)));
    return { bench: boxOf(triangles), hero: unionBounds(catalog, ids) };
  });
  const fit = registerBench(pairs);
  const { rotation: r, scale: s, translation: t } = fit;
  // Column-major 4 × 4, as transformPoint expects.
  const toHero = [
    r[0] * s,
    r[3] * s,
    r[6] * s,
    0,
    r[1] * s,
    r[4] * s,
    r[7] * s,
    0,
    r[2] * s,
    r[5] * s,
    r[8] * s,
    0,
    ...t,
    1,
  ];

  const out = new Document();
  const buffer = out.createBuffer();
  const scene = out.createScene('bench');
  const materials = new Map();
  const material = slot => {
    if (!materials.has(slot)) materials.set(slot, out.createMaterial(`Referencia | ${SLOT_TO_SOURCE[slot]}`));
    return materials.get(slot);
  };
  const report = {};
  for (const node of nodes) {
    const name = node.getName();
    const paletteIds = crosswalk.palette[name];
    const fallback = crosswalk.fallbackSlot[name];
    if (!paletteIds && !fallback) throw new Error(`${id}: node ${name} has no palette source`);
    const nearest = paletteIds
      ? triangleGrid(paletteIds.flatMap(partId => heroByPart.get(catalog.byId.get(partId).index) ?? []))
      : null;
    const mesh = out.createMesh(name);
    const counts = {};
    for (const primitive of node.getMesh().listPrimitives()) {
      // Bench-local vertices; the node keeps its own transform.
      const positions = primitive.getAttribute('POSITION');
      const normals = primitive.getAttribute('NORMAL');
      const indices = primitive.getIndices()?.getArray() ?? Array.from({ length: positions.getCount() }, (_, i) => i);
      const bySlot = new Map();
      const matrix = world.get(name);
      for (let i = 0; i < indices.length; i += 3) {
        let slot = fallback;
        if (nearest) {
          const centroid = [0, 0, 0];
          for (let k = 0; k < 3; k++) {
            const p = transformPoint(matrix, positions.getElement(indices[i + k], []), [0, 0, 0]);
            for (let axis = 0; axis < 3; axis++) centroid[axis] += p[axis] / 3;
          }
          slot = nearest(transformPoint(toHero, centroid, [0, 0, 0]));
        }
        if (!bySlot.has(slot)) bySlot.set(slot, []);
        bySlot.get(slot).push(indices[i], indices[i + 1], indices[i + 2]);
      }
      for (const [slot, list] of bySlot) {
        const remap = new Map();
        const p = [];
        const n = [];
        const index = list.map(vertex => {
          if (!remap.has(vertex)) {
            remap.set(vertex, remap.size);
            p.push(...positions.getElement(vertex, []));
            n.push(...normals.getElement(vertex, []));
          }
          return remap.get(vertex);
        });
        counts[slot] = (counts[slot] ?? 0) + list.length / 3;
        mesh.addPrimitive(
          out
            .createPrimitive()
            .setMaterial(material(slot))
            .setAttribute(
              'POSITION',
              out.createAccessor().setType('VEC3').setArray(new Float32Array(p)).setBuffer(buffer),
            )
            .setAttribute(
              'NORMAL',
              out.createAccessor().setType('VEC3').setArray(new Float32Array(n)).setBuffer(buffer),
            )
            .setIndices(out.createAccessor().setArray(new Uint32Array(index)).setBuffer(buffer)),
        );
      }
    }
    const copy = out.createNode(name).setMesh(mesh).setMatrix(node.getMatrix());
    scene.addChild(copy);
    report[name] = counts;
  }
  return { document: out, fit, report };
}

function bake(input, output) {
  const { stdout, stderr, error, status } = spawnSync(
    blender,
    blenderBakeArgs(input, bakeScript, output, { importGlb: true }),
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (error || status !== 0 || !existsSync(output))
    throw new Error(`Blender bake failed: ${(error?.message ?? '') + [stdout, stderr].join('\n').slice(-4000)}`);
  return JSON.parse(stdout.split('\n').find(line => line.startsWith('{"objects"')) ?? '{}');
}

async function main() {
  if (!existsSync(blender)) throw new Error(`Blender binary not found: ${blender} (set BLENDER_BIN)`);
  const io = await createIO();
  const catalog = parseHeroCatalog(JSON.parse(await readFile(path.join(runtime, 'hero-parts.json'), 'utf8')));
  const heroByPart = heroTriangles(await io.read(path.join(runtime, 'hero.glb')));
  const work = mkdtempSync(path.join(tmpdir(), 'taller-benches-'));
  try {
    for (const [id, file] of Object.entries(SOURCES)) {
      const { document, fit, report } = paletteBench(id, await io.read(path.join(runtime, file)), catalog, heroByPart);
      const unbaked = path.join(work, `${id}.glb`);
      const baked = path.join(work, `${id}-ao.glb`);
      await io.write(unbaked, document);
      const bakeReport = bake(unbaked, baked);
      const result = await io.read(baked);
      for (const node of result.getRoot().listNodes()) node.setExtras({});
      // Materials differ only by name (the slot): dedup must not merge them.
      await result.transform(
        dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH] }),
        prune(),
        meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
      );
      const outputFile = `assets/runtime/bench-${id}.glb`;
      await io.write(path.join(appRoot, outputFile), result);
      const entry = await upsertManifest({
        manifestPath,
        file: outputFile,
        origin: `built from assets/runtime/${file} and the hero palette (tools/asset-pipeline/scripts/build-benches.mjs)`,
      });
      console.log(
        JSON.stringify({
          bench: id,
          scale: fit.scale,
          residualMm: fit.residual * 1000,
          ...bakeReport,
          bytes: entry.bytes,
          slots: report,
        }),
      );
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

await main();
