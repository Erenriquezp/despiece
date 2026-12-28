import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createModelLoader } from '../src/engine/model-loader.js';

const root = new URL('../', import.meta.url);

test('every GLB decodes through the production loader, including Meshopt', async () => {
  const expected = {
    rueda_delantera: ['neumatico', 'rin', 'eje', 'horquilla', 'seguro', 'separador_izquierdo', 'separador_derecho'],
    transmision: ['cadena', 'corona', 'pinon', 'rin_trasero', 'rueda_trasera', 'soporte'],
    suspension: ['pata_derecha', 'pata_izquierda', 'resorte_derecho', 'resorte_izquierdo'],
    moto_completa: ['conectores', 'estructura', 'goma', 'paneles', 'rin', 'suspension', 'transmision'],
    eslabon: [],
    'bench-rueda': ['neumatico', 'rin', 'eje', 'horquilla', 'seguro', 'separador_izquierdo', 'separador_derecho'],
    'bench-transmision': ['cadena', 'corona', 'pinon', 'rin_trasero', 'rueda_trasera', 'soporte'],
    'bench-suspension': ['pata_derecha', 'pata_izquierda', 'resorte_derecho', 'resorte_izquierdo'],
  };
  for (const [name, nodes] of Object.entries(expected)) {
    const bytes = await readFile(new URL(`assets/runtime/${name}.glb`, root));
    const model = await createModelLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      '',
    );
    let meshes = 0;
    model.scene.traverse(object => {
      if (!object.isMesh) return;
      meshes++;
      assert.ok(object.geometry.attributes.position.count > 0);
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    });
    assert.ok(meshes > 0, name);
    for (const node of nodes) {
      const component = model.scene.getObjectByName(node);
      let componentMeshes = 0;
      component?.traverse(object => {
        if (object.isMesh) componentMeshes++;
      });
      assert.ok(componentMeshes > 0, `${name}: ${node}`);
    }
  }
});

test('runtime derivatives match the manifest without requiring private sources', async () => {
  const manifest = JSON.parse(await readFile(new URL('assets/runtime/manifest.json', root), 'utf8'));
  assert.equal(manifest.resources.length, 23);
  const actual = (await readdir(new URL('assets/runtime/', root))).filter(name => name !== 'manifest.json').sort();
  assert.deepEqual(actual, manifest.resources.map(item => item.file.split('/').at(-1)).sort());
  for (const item of manifest.resources) {
    assert.match(item.file, /^assets\/runtime\/[a-z_-]+\.(glb|json|png|webp)$/);
    const bytes = await readFile(new URL(item.file, root));
    assert.equal(bytes.length, item.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
    if (item.file.endsWith('.glb')) {
      assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
      assert.equal(bytes.readUInt32LE(4), 2);
      assert.equal(bytes.readUInt32LE(8), bytes.length);
      const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)).trim());
      assert.ok(json.nodes.length > 0);
      assert.ok(!(json.buffers ?? []).some(buffer => buffer.uri));
      assert.ok(!(json.images ?? []).some(image => image.uri));
    }
  }
});

test('published binaries carry no local paths, and images no text metadata', async () => {
  const names = (await readdir(new URL('assets/runtime/', root))).filter(name => /\.(png|webp|glb)$/.test(name));
  for (const name of names) {
    const bytes = await readFile(new URL(`assets/runtime/${name}`, root));
    // Renderers write the source file's full path, user name included, into the images they save.
    assert.doesNotMatch(bytes.toString('latin1'), /[A-Z]:[\\/]+Users|\/(Users|home)\/\w/i, name);
    if (name.endsWith('.png'))
      for (let at = 8; at < bytes.length; at += 12 + bytes.readUInt32BE(at))
        assert.doesNotMatch(bytes.toString('latin1', at + 4, at + 8), /^(tEXt|zTXt|iTXt|eXIf)$/, name);
  }
});

test('mission files are named one by one, so the build ships nothing else', async () => {
  // A template in new URL() makes Vite bundle the whole folder.
  const source = await readFile(new URL('src/features/missions/presentations.js', root), 'utf8');
  assert.doesNotMatch(source, /new URL\(`/);
});

test('application sources only reference files inside the app root', async () => {
  const files = (await readdir(root, { recursive: true }))
    .map(name => name.replaceAll('\\', '/'))
    .filter(
      name => /\.(js|html|css)$/.test(name) && !/^(node_modules|dist|tests)\//.test(name) && !name.startsWith('vite.'),
    );
  assert.ok(
    files.some(name => name.startsWith('src/pages/')),
    'expected page controllers under src/pages',
  );
  const reference = /(?:from\s*|import\s*\(?\s*|url\(\s*|(?:src|href)=\s*)['"]?(\.{1,2}\/[^'")\s?]+)/g;
  for (const name of files) {
    const source = await readFile(new URL(name, root), 'utf8');
    for (const [, specifier] of source.matchAll(reference)) {
      const target = new URL(specifier, new URL(name, root));
      assert.ok(target.href.startsWith(root.href), `${name} references outside the app: ${specifier}`);
    }
  }
});
