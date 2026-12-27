import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { Document, NodeIO } from '@gltf-transform/core';
import { buildHero } from '../scripts/build-hero.mjs';
import { addTriangle, addVertexAO } from './hero-fixtures.mjs';

const entry = new URL('../scripts/build-hero.mjs', import.meta.url).href;
const fixturesModule = new URL('./hero-fixtures.mjs', import.meta.url).href;

async function fakeBake(input, output) {
  const io = new NodeIO();
  const document = await io.read(input);
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) addVertexAO(document, primitive);
  }
  await io.write(output, document);
}

// The fixture bike has one part, so it takes no modelled ones.
const noDetails = { replaced: [], extended: [], parts: [] };
async function fakeModel(output) {
  const document = new Document();
  document.createScene();
  await new NodeIO().write(output, document);
  return { details: 0, triangles: 0 };
}

async function fixtures(t) {
  const root = await mkdtemp(join(tmpdir(), 'taller-hero-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const sourceAssets = join(root, 'sources');
  const runtime = join(root, 'apps', 'web', 'assets', 'runtime');
  const report = join(root, 'tools', 'asset-pipeline', 'reports', 'hero.json');
  const source = join(sourceAssets, 'reference-gltf', 'moto_ensamblaje_v04_render.gltf');
  const outputs = [join(runtime, 'hero.glb'), join(runtime, 'hero-parts.json'), report, join(runtime, 'manifest.json')];
  await Promise.all([dirname(source), runtime, dirname(report)].map(dir => mkdir(dir, { recursive: true })));
  await Promise.all(
    outputs.map((file, i) => writeFile(file, ['previous GLB', '{}\n', '{}\n', '{"resources":[]}\n'][i])),
  );
  const detailSpecFile = join(root, 'detail-parts.json');
  const overridesFile = join(root, 'overrides.json');
  await Promise.all([
    writeFile(detailSpecFile, JSON.stringify(noDetails)),
    writeFile(overridesFile, JSON.stringify({ systems: [], parts: {} })),
  ]);
  return { root, sourceAssets, runtime, report, source, outputs, detailSpecFile, overridesFile, model: fakeModel };
}

async function writeModels({ source, runtime }) {
  const document = new Document();
  const scene = document.createScene();
  const primitive = addTriangle(document, scene, document.createBuffer(), 'Source node');
  const io = new NodeIO();
  // A self-contained GLB is also readable under the production .gltf filename.
  await writeFile(source, await io.writeBinary(document));
  primitive.setMaterial(document.createMaterial('Referencia | rojo'));
  await io.write(join(runtime, 'moto_completa.glb'), document);
}

for (const [label, reason] of [
  ['missing source', /Hero source not found/],
  ['changed SHA-256', /source SHA-256 changed/],
  ['forced GLB budget failure', /GLB size budget/],
]) {
  test(`build fails on ${label} and leaves all four published files unchanged`, async t => {
    const context = await fixtures(t);
    if (label !== 'missing source') await writeModels(context);
    const sourceSha256 =
      label === 'forced GLB budget failure'
        ? createHash('sha256')
            .update(await readFile(context.source))
            .digest('hex')
        : '0'.repeat(64);
    await writeFile(context.report, JSON.stringify({ sourceSha256 }));
    const before = await Promise.all(context.outputs.map(file => readFile(file)));
    const options = {
      root: context.root,
      sourceAssets: context.sourceAssets,
      detailSpecFile: context.detailSpecFile,
      overridesFile: context.overridesFile,
      maxGlbBytes: label === 'forced GLB budget failure' ? 1 : undefined,
    };
    const { status, stderr } = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { buildHero } from ${JSON.stringify(entry)};
        import { addVertexAO } from ${JSON.stringify(fixturesModule)};
        import { Document, NodeIO } from '@gltf-transform/core';
        ${fakeBake}
        ${fakeModel}
        await buildHero({ ...${JSON.stringify(options)}, bake: fakeBake, model: fakeModel });`,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(status, 1, stderr);
    assert.match(stderr, reason);
    assert.deepEqual(await Promise.all(context.outputs.map(file => readFile(file))), before);
  });
}

test('reports Blender failure and exits nonzero without publishing hero files', async t => {
  const context = await fixtures(t);
  await rm(context.report);
  await writeModels(context);
  const outputs = context.outputs.filter(file => file !== context.report);
  const before = await Promise.all(outputs.map(file => readFile(file)));
  const options = { root: context.root, sourceAssets: context.sourceAssets };
  const { status, stderr } = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { buildHero } from ${JSON.stringify(entry)}; await buildHero(${JSON.stringify(options)});`,
    ],
    { encoding: 'utf8', env: { ...process.env, BLENDER_BIN: process.execPath } },
  );
  assert.ok(status > 0, stderr);
  assert.match(stderr, /Blender failed \(exit code 9\)/);
  assert.match(stderr, /bad option: --background/);
  assert.deepEqual(await Promise.all(outputs.map(file => readFile(file))), before);
  assert.deepEqual((await readdir(context.root)).sort(), [
    'apps',
    'detail-parts.json',
    'overrides.json',
    'sources',
    'tools',
  ]);
});

test('records a first source hash and replaces it only when accepting a new export', async t => {
  const context = await fixtures(t);
  await rm(context.report);
  await writeModels(context);
  const first = await buildHero({ ...context, bake: fakeBake });
  assert.equal(
    first.sourceSha256,
    createHash('sha256')
      .update(await readFile(context.source))
      .digest('hex'),
  );

  const io = new NodeIO();
  const document = await io.read(context.source);
  document.getRoot().listNodes()[0].setName('Renamed source node');
  await writeFile(context.source, await io.writeBinary(document));
  const second = await buildHero({ ...context, bake: fakeBake, acceptNewSource: true });
  assert.notEqual(second.sourceSha256, first.sourceSha256);
  assert.equal(JSON.parse(await readFile(context.report)).sourceSha256, second.sourceSha256);
});

test('the shipped triangle count must match simplification minus what the bake dropped', async t => {
  const context = await fixtures(t);
  await rm(context.report);
  await writeModels(context);
  const built = await buildHero({ ...context, bake: fakeBake });
  const report = JSON.parse(await readFile(context.report));
  assert.equal(report.triangles.droppedDegenerate, 0);
  assert.equal(report.triangles.achieved, report.triangles.simplified);
  assert.equal(built.triangles.achieved, report.triangles.achieved);

  // A bake that claims to have dropped a triangle it kept is caught before anything is published.
  const before = await readFile(join(context.runtime, 'hero.glb'));
  const lying = async (input, output) => ({ ...(await fakeBake(input, output)), droppedDegenerate: 1 });
  await assert.rejects(buildHero({ ...context, bake: lying }), /differs from the simplification and bake reports/);
  assert.deepEqual(await readFile(join(context.runtime, 'hero.glb')), before);
});
