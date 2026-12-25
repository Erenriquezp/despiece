import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isShellRoute, retiredPageRedirect } from '../vite-spa-fallback.js';
import { fillCatalogFacts } from '../vite-catalog-facts.js';

test('the dev and preview servers hand the shell its client-side routes', () => {
  for (const url of [
    '/explorar',
    '/explorar/',
    '/explorar/motor',
    '/explorar/motor?x=1',
    '/explorar#a',
    '/taller/rueda',
    '/taller/rueda/',
    '/showroom',
    '/showroom/?x=1',
  ])
    assert.ok(isShellRoute(url), url);
  for (const url of [
    '/',
    '/index.html',
    '/rueda.html',
    '/explorar/motor/extra',
    '/explorarx',
    '/showroom/x',
    '/src/pages/x.js',
  ])
    assert.ok(!isShellRoute(url), url);
});

test('the dev and preview servers redirect the retired pages', () => {
  assert.equal(retiredPageRedirect('/rueda.html'), '/taller/rueda');
  assert.equal(retiredPageRedirect('/rueda.html?nivel=desmontaje'), '/taller/rueda');
  assert.equal(retiredPageRedirect('/taller.html'), '/taller');
  assert.equal(retiredPageRedirect('/lookdev.html'), null);
});

test('_redirects lists every retired page above the shell rewrites', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');
  const rules = redirects.split(/\r?\n/).map(line => line.trim().split(/\s+/));
  const firstRewrite = rules.findIndex(([, destination, status]) => destination === '/index.html' && status === '200');
  assert.ok(firstRewrite >= 0, 'expected shell rewrites');
  for (const [path, destination] of [
    ['/rueda.html', '/taller/rueda'],
    ['/taller.html', '/taller'],
    ['/transmision.html', '/taller/transmision'],
    ['/suspension.html', '/taller/suspension'],
    ['/evaluacion.html', '/taller'],
  ]) {
    const index = rules.findIndex(([source]) => source === path);
    assert.ok(index >= 0 && index < firstRewrite, `${path} must appear above the shell rewrites`);
    assert.deepEqual(rules[index], [path, destination, '301']);
  }
});

test('static HTML gets piece and system counts from the catalog, before any JavaScript runs', async () => {
  const catalog = JSON.parse(await readFile(new URL('../assets/runtime/hero-parts.json', import.meta.url), 'utf8'));
  const html = fillCatalogFacts('<h1>Una moto de {{piezas}} piezas · {{sistemas}} sistemas</h1>', catalog);
  const used = new Set(catalog.parts.map(part => part.system)).size; // a declared system with no parts does not count
  assert.equal(html, `<h1>Una moto de ${catalog.parts.length} piezas · ${used} sistemas</h1>`);
  assert.equal(used, 10);
  // The visitor is the next piece, whatever the count is.
  assert.equal(fillCatalogFacts('La {{siguiente}} eres tú.', catalog), `La ${catalog.parts.length + 1} eres tú.`);
});

test('an unknown placeholder fails loudly instead of shipping braces', () => {
  assert.throws(() => fillCatalogFacts('{{piezaz}}', { parts: [], systems: [] }), /piezaz/);
});
