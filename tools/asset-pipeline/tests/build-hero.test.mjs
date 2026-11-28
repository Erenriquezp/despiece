import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { Document, NodeIO } from '@gltf-transform/core';
import { buildHero } from '../scripts/build-hero.mjs';
import { addTriangle } from './hero-fixtures.mjs';

const entry = new URL('../scripts/build-hero.mjs', import.meta.url).href;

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
  return { root, sourceAssets, runtime, report, source, outputs };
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
      maxGlbBytes: label === 'forced GLB budget failure' ? 1 : undefined,
    };
    const { status, stderr } = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { buildHero } from ${JSON.stringify(entry)}; await buildHero(${JSON.stringify(options)});`,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(status, 1, stderr);
    assert.match(stderr, reason);
    assert.deepEqual(await Promise.all(context.outputs.map(file => readFile(file))), before);
  });
}

test('records a first source hash and replaces it only when accepting a new export', async t => {
  const context = await fixtures(t);
  await rm(context.report);
  await writeModels(context);
  const first = await buildHero(context);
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
  const second = await buildHero({ ...context, acceptNewSource: true });
  assert.notEqual(second.sourceSha256, first.sourceSha256);
  assert.equal(JSON.parse(await readFile(context.report)).sourceSha256, second.sourceSha256);
});
