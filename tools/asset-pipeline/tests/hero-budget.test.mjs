import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { heroIO } from '../scripts/hero/pack.mjs';
import { validateCatalog, validateHero } from '../scripts/hero/validate-hero.mjs';

const web = new URL('../../../apps/web/', import.meta.url);
const read = file => readFile(new URL(file, web));

test('the web sample catalog validates against the shared 2020-12 schema', async () => {
  validateCatalog(JSON.parse(await read('tests/fixtures/hero-parts.sample.json')));
});

test('shipped hero passes catalog, geometry, privacy, validator and manifest gates', async () => {
  const [glb, json, manifest] = await Promise.all(
    ['hero.glb', 'hero-parts.json', 'manifest.json'].map(file => read(`assets/runtime/${file}`)),
  );
  const io = await heroIO();
  const catalog = JSON.parse(json);
  assert.ok(glb.length <= 9_000_000);
  assert.ok(glb.length + json.length <= 10_000_000);
  assert.doesNotMatch(json.toString(), /Objeto_|[A-Za-z]:[\\/]|Lego/i);
  const { json: metadata } = await io.binaryToJSON(glb);
  assert.doesNotMatch(JSON.stringify(metadata), /Objeto_|[A-Za-z]:[\\/]|Lego/i);
  const document = await io.readBinary(glb);
  const used = new Set();
  for (const mesh of document.getRoot().listMeshes()) {
    assert.ok(catalog.slots.includes(mesh.getExtras().slot));
    const [primitive] = mesh.listPrimitives();
    assert.deepEqual(primitive.listSemantics().sort(), ['COLOR_0', 'NORMAL', 'POSITION', '_PART']);
    const ao = primitive.getAttribute('COLOR_0');
    assert.equal(ao.getComponentType(), 5121);
    assert.equal(ao.getNormalized(), true);
    const parts = primitive.getAttribute('_PART');
    assert.equal(parts.getComponentType(), 5123);
    assert.equal(parts.getNormalized(), false);
    assert.equal(parts.getType(), 'SCALAR');
    assert.ok(parts.getArray().every(index => catalog.parts[index]?.index === index));
    const indices = primitive.getIndices().getArray();
    for (let i = 0; i < indices.length; i += 3) used.add(parts.getScalar(indices[i]));
  }
  assert.equal(used.size, catalog.parts.length);
  const { triangles, meshCount } = await validateHero(glb, json, io);
  assert.ok(triangles <= 700_000);
  assert.ok(meshCount <= 17);
  for (const [name, bytes] of [
    ['hero.glb', glb],
    ['hero-parts.json', json],
  ]) {
    const entry = JSON.parse(manifest).resources.find(resource => resource.file === `assets/runtime/${name}`);
    assert.equal(entry.bytes, bytes.length);
    assert.equal(entry.sha256, createHash('sha256').update(bytes).digest('hex'));
  }
});
