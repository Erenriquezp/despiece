import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { blenderBakeArgs } from '../scripts/blender-args.mjs';

test('Blender propagates Python failures and receives script arguments separately', () => {
  assert.deepEqual(blenderBakeArgs('source model.blend', 'bake script.py', 'baked model.glb'), [
    '--background',
    '--factory-startup',
    'source model.blend',
    '--python-exit-code',
    '1',
    '--python',
    'bake script.py',
    '--',
    '--out',
    'baked model.glb',
  ]);
});

test('passes the intermediate GLB to the hero script for import', () => {
  assert.deepEqual(blenderBakeArgs('assembled bike.glb', 'hero bake.py', 'baked bike.glb', { importGlb: true }), [
    '--background',
    '--factory-startup',
    '--python-exit-code',
    '1',
    '--python',
    'hero bake.py',
    '--',
    '--in',
    'assembled bike.glb',
    '--out',
    'baked bike.glb',
  ]);
});

test('the pipeline reports the Blender process error and returns its exit status', t => {
  const sourceRoot = mkdtempSync(join(tmpdir(), 'taller-blender-test-'));
  t.after(() => rmSync(sourceRoot, { recursive: true, force: true }));
  // Satisfy the path check without writing a Blender file or invoking Blender.
  mkdirSync(join(sourceRoot, 'blender', 'moto_completa.blend'), { recursive: true });
  const script = fileURLToPath(new URL('../scripts/build-lookdev.mjs', import.meta.url));
  const { status, stderr } = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      BLENDER_BIN: process.execPath,
      TALLER_SOURCE_ASSETS: sourceRoot,
      TEMP: sourceRoot,
      TMPDIR: sourceRoot,
    },
  });
  // Node serves as the stand-in executable and exits 9 for an unknown CLI flag.
  assert.equal(status, 9, stderr);
  assert.match(stderr, /Blender bake failed \(exit code 9\)/);
  assert.match(stderr, /bad option: --background/);
  assert.deepEqual(readdirSync(sourceRoot), ['blender']);
});
