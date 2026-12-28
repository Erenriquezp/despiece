import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { parseAst } from 'rollup/parseAst';
import config from '../vite.restricted.config.js';

const app = new URL('../', import.meta.url);

function createTestServer() {
  return createServer({
    ...config,
    root: fileURLToPath(app),
    configFile: false,
    logLevel: 'silent',
    // These requests need no file watching, which can outlive an early assertion failure.
    server: { ...config.server, host: '127.0.0.1', port: 0, open: false, watch: null },
  });
}

test('the dev server answers the retired pages with a 301 to their shell route', { timeout: 30000 }, async t => {
  const server = await createTestServer();
  t.after(() => server.close());
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  for (const [path, destination] of [
    ['/transmision.html', '/taller/transmision'],
    ['/suspension.html', '/taller/suspension'],
    ['/evaluacion.html', '/taller'],
  ]) {
    for (const query of ['', '?x=1']) {
      const url = path + query;
      const response = await fetch(origin + url, { redirect: 'manual' });
      await response.body?.cancel();
      assert.equal(response.status, 301, url);
      assert.equal(response.headers.get('location'), destination, url);
    }
  }
});

test('restricted development serves all entry module graphs and denies private files', { timeout: 30000 }, async t => {
  const server = await createTestServer();
  try {
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    const queue = ['/src/pages/experience.js', '/src/pages/memoria.js', '/src/pages/lookdev.js'];
    const visited = new Set();
    for (const page of ['index.html', 'lookdev.html']) {
      const response = await fetch(`${origin}/${page}`);
      assert.equal(response.status, 200, page);
      const html = await response.text();
      assert.match(html, /<script type="module"/);
      const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1];
      assert.ok(head, page);
      const stylesheet = { 'lookdev.html': 'lookdev', 'index.html': 'experience' }[page];
      assert.match(
        head,
        new RegExp(`<link rel="stylesheet" href="(?:\\./|/)src/styles/${stylesheet}\\.css">`),
        `CSS must load before JS: ${page}`,
      );
    }
    // Client-side routes of the shell are served the shell itself (ADR 0008), with catalog facts filled in.
    const shell = await (await fetch(`${origin}/explorar/motor`)).text();
    assert.match(shell, /src\/pages\/experience\.js/);
    assert.doesNotMatch(shell, /\{\{/);
    const memoria = await (await fetch(`${origin}/memoria`)).text();
    assert.match(memoria, /src\/pages\/memoria\.js/);
    assert.doesNotMatch(memoria, /\{\{/);
    const stylesheet = await fetch(origin + '/src/styles/experience.css', { headers: { Accept: 'text/css' } });
    assert.equal(stylesheet.status, 200);
    assert.match(stylesheet.headers.get('content-type'), /text\/css/);
    assert.match(await stylesheet.text(), /:root\s*\{/);
    while (queue.length) {
      const route = queue.shift();
      if (visited.has(route)) continue;
      visited.add(route);
      const response = await fetch(origin + route);
      assert.equal(response.status, 200, route);
      const text = await response.text();
      assert.doesNotMatch(text, /\.\.\/modelos\//, route);
      const imports = [];
      const walk = node => {
        if (!node || typeof node !== 'object') return;
        if (
          ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(
            node.type,
          ) &&
          typeof node.source?.value === 'string'
        )
          imports.push(node.source.value);
        for (const value of Object.values(node)) {
          if (Array.isArray(value)) value.forEach(walk);
          else if (value && typeof value === 'object') walk(value);
        }
      };
      walk(parseAst(text));
      for (const specifier of imports) {
        assert.ok(
          specifier.startsWith('/') || specifier.startsWith('.'),
          `Unresolved dependency ${specifier} in ${route}`,
        );
        const url = new URL(specifier, origin + route);
        assert.equal(url.origin, origin);
        queue.push(url.pathname + url.search);
      }
      assert.ok(visited.size < 400, 'Unexpected module graph expansion');
    }
    assert.ok([...visited].some(route => route.includes('three.core.js')));
    assert.ok([...visited].some(route => route.includes('GLTFLoader.js')));
    assert.ok([...visited].some(route => route.includes('meshopt_decoder.module.js')));
    assert.ok([...visited].some(route => route.endsWith('/packages/assembly-core/src/index.js')));
    const model = await fetch(origin + '/assets/runtime/moto_completa.glb');
    assert.equal(model.status, 200);
    assert.equal(Buffer.from(await model.arrayBuffer()).toString('ascii', 0, 4), 'glTF');
    // The repository root package.json lives outside the app root and must not be served.
    const privatePath = fileURLToPath(new URL('../../package.json', app)).replaceAll('\\', '/');
    assert.ok(existsSync(privatePath), 'outside-root probe file must exist for the 403 check to be meaningful');
    const denied = await fetch(origin + '/@fs/' + privatePath);
    assert.equal(denied.status, 403);
    t.diagnostic(`Five HTML entries and ${visited.size} module URLs returned 200; outside-root access returned 403.`);
  } finally {
    await server.close();
  }
});
