import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { createBackup, createMemoryStorage } from '@despiece/assembly-core';

const root = new URL('../', import.meta.url);

test('visitors only see the current names (ADR 0009)', async () => {
  const files = (await readdir(new URL('src/', root), { recursive: true }))
    .map(name => `src/${name.replaceAll('\\', '/')}`)
    .filter(name => name.endsWith('.js'));
  for (const name of [...files, 'index.html', 'memoria.html', 'lookdev.html', 'public/moto.html']) {
    const text = await readFile(new URL(name, root), 'utf8');
    assert.doesNotMatch(text, /Taller Moto|Taller <span>|[Aa]l taller|'(Taller|Showroom|Ensamblaje final)'/, name);
  }
});

test('the new name does not touch what players have saved', () => {
  assert.equal(createBackup(createMemoryStorage()).format, 'taller-moto');
});
