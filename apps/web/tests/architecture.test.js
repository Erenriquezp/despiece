import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const src = new URL('../src/', import.meta.url);
const sources = async folder => (await readdir(new URL(folder, src), { recursive: true }))
  .map(name => name.replaceAll('\\', '/'))
  .filter(name => name.endsWith('.js'))
  .map(name => `${folder}${name}`);
const importsOf = text => [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map(match => match[1]);

// Layer rules (see docs/architecture.md):
//   pages    -> features, engine, domain
//   features -> engine, domain
//   engine   -> three only
//   domain   -> nothing rendering- or DOM-related
test('domain layer stays free of Three.js, DOM and upper layers', async () => {
  for (const file of await sources('domain/')) {
    const text = await readFile(new URL(file, src), 'utf8');
    for (const specifier of importsOf(text)) {
      assert.ok(!specifier.startsWith('three'), `${file} imports ${specifier}`);
      assert.ok(!/\/(engine|features|pages)\//.test(specifier), `${file} imports ${specifier}`);
    }
    assert.doesNotMatch(text, /\bdocument\.|\bwindow\./, `${file} touches the DOM`);
  }
});

test('engine and features never import page controllers', async () => {
  for (const file of [...await sources('engine/'), ...await sources('features/')]) {
    const text = await readFile(new URL(file, src), 'utf8');
    for (const specifier of importsOf(text)) assert.ok(!/\/pages\//.test(specifier), `${file} imports ${specifier}`);
  }
  for (const file of await sources('engine/')) {
    const text = await readFile(new URL(file, src), 'utf8');
    for (const specifier of importsOf(text)) assert.ok(!/\/(features|domain)\//.test(specifier), `${file} imports ${specifier}`);
  }
});
