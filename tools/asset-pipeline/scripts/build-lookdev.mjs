// Build apps/web/assets/runtime/moto_completa_ao.glb from the private Blender source.
// Inputs:  TALLER_SOURCE_ASSETS (default: <repo>/../source-assets), BLENDER_BIN.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { blenderBakeArgs } from './blender-args.mjs';
import { upsertManifest } from './manifest.mjs';

async function compressMeshopt(input, output) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(input);
  await document.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(output, document);
}

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const sourceAssets = path.resolve(process.env.TALLER_SOURCE_ASSETS ?? path.join(repoRoot, '..', 'source-assets'));
const blender = process.env.BLENDER_BIN ?? 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const source = path.join(sourceAssets, 'blender', 'moto_completa.blend');
const bakeScript = fileURLToPath(new URL('../blender/bake_vertex_ao.py', import.meta.url));
const appRoot = path.join(repoRoot, 'apps', 'web');
const outputFile = 'assets/runtime/moto_completa_ao.glb';

for (const [label, file] of [
  ['Blender source', source],
  ['Blender binary', blender],
]) {
  if (!existsSync(file)) throw new Error(`${label} not found: ${file} (set TALLER_SOURCE_ASSETS / BLENDER_BIN)`);
}

const work = mkdtempSync(path.join(tmpdir(), 'taller-lookdev-'));
try {
  const baked = path.join(work, 'baked.glb');
  const {
    stdout: log,
    stderr,
    error,
    status,
    signal,
  } = spawnSync(blender, blenderBakeArgs(source, bakeScript, baked), {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (error || status !== 0) {
    const reason = error?.message ?? (signal ? `signal ${signal}` : `exit code ${status}`);
    const details = [log, stderr].filter(Boolean).join('\n').trim().slice(-4000);
    console.error(`Blender bake failed (${reason})${details ? `:\n${details}` : '.'}`);
    process.exitCode = status || 1;
  } else {
    const report = log.split('\n').find(line => line.startsWith('{"objects"'));
    if (!report || !existsSync(baked)) throw new Error(`Blender bake failed:\n${log.slice(-4000)}`);
    console.log('blender:', report);

    await compressMeshopt(baked, path.join(appRoot, outputFile));

    const entry = await upsertManifest({
      manifestPath: path.join(appRoot, 'assets', 'runtime', 'manifest.json'),
      file: outputFile,
      origin: 'private workspace: source-assets/blender/moto_completa.blend (vertex AO bake via tools/asset-pipeline)',
    });
    console.log('written:', outputFile, entry);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
