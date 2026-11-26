import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const src = new URL('../src/', import.meta.url);
const core = new URL('../../../packages/assembly-core/src/', import.meta.url);
const sources = async (folder, root = src) =>
  (await readdir(new URL(folder, root), { recursive: true }))
    .map(name => name.replaceAll('\\', '/'))
    .filter(name => name.endsWith('.js'))
    .map(name => `${folder}${name}`);
const importsOf = text => [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map(match => match[1]);

// Layer rules (see docs/architecture.md):
//   pages    -> features, engine, web domain, assembly core, storage adapter
//   features -> engine, web domain, assembly core
//   engine   -> other engine modules and three
//   domain and assembly core -> no rendering, DOM or browser storage
test('assembly core imports only its own modules and uses no browser globals', async () => {
  const files = await sources('', core);
  assert.ok(files.includes('index.js'));
  for (const file of files) {
    const url = new URL(file, core);
    const text = await readFile(url, 'utf8');
    for (const specifier of importsOf(text)) {
      assert.ok(isLocalModule(specifier, url, core), `${file} imports ${specifier}`);
    }
    assert.doesNotMatch(text, /\b(?:document|window|localStorage)\b/, `${file} uses a browser global`);
  }
});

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

test('engine and features never import page controllers and engine depends only on Three.js', async () => {
  for (const file of [...(await sources('engine/')), ...(await sources('features/'))]) {
    const text = await readFile(new URL(file, src), 'utf8');
    for (const specifier of importsOf(text)) assert.ok(!/\/pages\//.test(specifier), `${file} imports ${specifier}`);
  }
  const engine = new URL('engine/', src);
  for (const file of await sources('engine/')) {
    const url = new URL(file, src);
    const text = await readFile(url, 'utf8');
    for (const specifier of importsOf(text)) {
      assert.ok(
        /^three(?:\/|$)/.test(specifier) || isLocalModule(specifier, url, engine),
        `${file} imports ${specifier}`,
      );
    }
  }
});

function isLocalModule(specifier, importer, layer) {
  return /^\.\.?\//.test(specifier) && new URL(specifier, importer).href.startsWith(layer.href);
}
