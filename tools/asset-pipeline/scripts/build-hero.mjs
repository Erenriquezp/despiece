import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { blenderBakeArgs } from './blender-args.mjs';
import { upsertManifest } from './manifest.mjs';
import { applyDetails } from './hero/detail-parts.mjs';
import { simplifyParts, TRIANGLE_BUDGET } from './hero/allocate-triangles.mjs';
import { groupParts } from './hero/group-parts.mjs';
import { defaultPartId, mergeSlots, writeIntermediate } from './hero/merge-slots.mjs';
import { applySlotOverrides } from './hero/slot-overrides.mjs';
import { heroIO, pack } from './hero/pack.mjs';
import { recoverPalette } from './hero/transfer-slots.mjs';
import { GLB_LIMIT, measureGeometry, validateHero } from './hero/validate-hero.mjs';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const runtime = 'assets/runtime';
const clipSeconds = 10.1333;
const origin = 'private workspace: reference export (hero asset pipeline)';
const require = createRequire(import.meta.url);
const bakeScript = fileURLToPath(new URL('../blender/bake_hero_ao.py', import.meta.url));
const detailScript = fileURLToPath(new URL('../blender/detail_parts.py', import.meta.url));

function runBlender(args, reportPrefix) {
  const blender = process.env.BLENDER_BIN ?? 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
  const {
    stdout: log,
    stderr,
    error,
    status,
    signal,
  } = spawnSync(blender, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (error || status !== 0) {
    const reason = error?.message ?? (signal ? `signal ${signal}` : `exit code ${status}`);
    const details = [log, stderr].filter(Boolean).join('\n').trim().slice(-4000);
    throw Object.assign(new Error(`Blender failed (${reason})${details ? `:\n${details}` : '.'}`), {
      exitCode: status || 1,
    });
  }
  const report = log
    .split('\n')
    .find(line => line.startsWith(reportPrefix))
    ?.trim();
  if (!report) throw new Error(`Blender reported nothing:\n${log.slice(-4000)}`);
  console.log('blender:', report);
  return JSON.parse(report);
}

const bakeHeroAO = (input, output) =>
  runBlender(blenderBakeArgs(input, bakeScript, output, { importGlb: true }), '{"objects"');

const modelDetails = output =>
  runBlender(
    ['--background', '--factory-startup', '--python-exit-code', '1', '--python', detailScript, '--', '--out', output],
    '{"details"',
  );

async function hashSource(file) {
  const hash = createHash('sha256');
  try {
    for await (const chunk of createReadStream(file)) hash.update(chunk);
  } catch (error) {
    if (error.code === 'ENOENT')
      throw new Error('Hero source not found. Set TALLER_SOURCE_ASSETS to the private source-assets directory.', {
        cause: error,
      });
    throw error;
  }
  return hash.digest('hex');
}

async function previousSource(reportFile) {
  try {
    const { sourceSha256 } = JSON.parse(await readFile(reportFile, 'utf8'));
    if (!/^[a-f0-9]{64}$/.test(sourceSha256))
      throw new Error('Previous hero report is missing a valid source SHA-256.');
    return sourceSha256;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function packageVersion(name) {
  let dir = path.dirname(require.resolve(name));
  while (dir !== path.dirname(dir)) {
    const packageFile = await readFile(path.join(dir, 'package.json'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (packageFile) {
      const pkg = JSON.parse(packageFile);
      if (pkg.name === name) return pkg.version;
    }
    dir = path.dirname(dir);
  }
  throw new Error(`Could not read tool version for ${name}.`);
}

async function publish(work, files) {
  for (const [, target] of files) await mkdir(path.dirname(target), { recursive: true });
  const backups = await Promise.all(
    files.map(async ([, target], i) => {
      const backup = path.join(work, `backup-${i}`);
      try {
        await copyFile(target, backup);
        return backup;
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    }),
  );
  let installed = 0;
  try {
    for (const [staged, target] of files) {
      await rename(staged, target);
      installed++;
    }
  } catch (error) {
    const restored = await Promise.allSettled(
      files.slice(0, installed).map(([, target], i) => (backups[i] ? rename(backups[i], target) : rm(target))),
    );
    const failures = restored.filter(result => result.status === 'rejected');
    if (failures.length)
      throw new AggregateError(
        failures.map(result => result.reason),
        `Hero publication and rollback failed. Backups remain in ${work}.`,
        { cause: error },
      );
    throw error;
  }
}

export async function buildHero({
  root = repoRoot,
  sourceAssets = process.env.TALLER_SOURCE_ASSETS ?? path.resolve(root, '..', 'source-assets'),
  acceptNewSource = false,
  maxGlbBytes = GLB_LIMIT,
  bake = bakeHeroAO,
  model = modelDetails,
  overridesFile = new URL('../hero/overrides.json', import.meta.url),
  detailSpecFile = new URL('../hero/detail-parts.json', import.meta.url),
} = {}) {
  const web = path.join(root, 'apps', 'web');
  const reportFile = path.join(root, 'tools', 'asset-pipeline', 'reports', 'hero.json');
  const source = path.join(sourceAssets, 'reference-gltf', 'moto_ensamblaje_v04_render.gltf');
  const lockFile = path.join(root, '.taller-hero-build.lock');
  const lock = await open(lockFile, 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error('A hero build is already using this working copy.', { cause: error });
    throw error;
  });
  let work;
  let keepBackups = false;
  try {
    const sourceSha256 = await hashSource(source);
    const recorded = await previousSource(reportFile);
    if (recorded && recorded !== sourceSha256 && !acceptNewSource) {
      throw new Error(
        `Hero source SHA-256 changed (expected ${recorded}, found ${sourceSha256}). Check TALLER_SOURCE_ASSETS or pass --accept-new-source for an intentional re-export.`,
      );
    }
    work = await mkdtemp(path.join(root, '.taller-hero-build-'));
    const stagedRuntime = path.join(work, runtime);
    await mkdir(stagedRuntime, { recursive: true });
    const io = await heroIO();
    const [sourceDocument, paletteDocument, overrides, detailSpec] = await Promise.all([
      io.read(source),
      io.read(path.join(web, runtime, 'moto_completa.glb')),
      readFile(overridesFile, 'utf8').then(JSON.parse),
      readFile(detailSpecFile, 'utf8').then(JSON.parse),
    ]);
    const grouped = groupParts(sourceDocument, { clipSeconds });
    const {
      registration,
      slotsByMesh,
      trianglesBySlot: sourceBySlot,
      totalTriangles,
      lowConfidenceTriangles,
      lowConfidence,
    } = recoverPalette(grouped, paletteDocument);
    const kit = grouped.map(part => {
      const id = defaultPartId(part.ordinal);
      const override = overrides.parts[id];
      return {
        ...part,
        id: override?.id ?? id,
        name: override?.name ?? `Pieza ${part.ordinal}`,
        system: override?.system ?? 'sin-asignar',
      };
    });
    const detailFile = path.join(work, 'details.glb');
    const modelled = await model(detailFile);
    const parts = applyDetails(kit, await io.read(detailFile), detailSpec);
    const moving = parts.filter(part =>
      part.path.some(key => key.slice(1).some(value => Math.abs(value) >= 1e-6)),
    ).length;
    const allocation = await simplifyParts(parts, TRIANGLE_BUDGET);
    const intermediate = path.join(work, 'intermediate.glb');
    const baked = path.join(work, 'baked.glb');
    await writeIntermediate(parts, applySlotOverrides(grouped, slotsByMesh, overrides, defaultPartId), intermediate);
    // Blender drops the few degenerate triangles simplification leaves; the bake reports how many.
    const bakeReport = { droppedDegenerate: 0, ...(await bake(intermediate, baked)) };
    const packed = await pack(mergeSlots(await io.read(baked)));
    const glbFile = path.join(stagedRuntime, 'hero.glb');
    const jsonFile = path.join(stagedRuntime, 'hero-parts.json');
    const stagedReport = path.join(work, 'hero.json');
    await io.write(glbFile, packed);
    const glb = await readFile(glbFile);
    if (glb.length > maxGlbBytes)
      throw new Error(`Hero GLB size budget exceeded: ${glb.length} > ${maxGlbBytes} bytes.`);
    const geometry = measureGeometry(await io.readBinary(glb), parts.length);
    const catalog = {
      version: 1,
      clip: { seconds: clipSeconds },
      slots: Object.keys(geometry.trianglesBySlot),
      systems: [{ id: 'sin-asignar', name: 'Sin asignar' }, ...overrides.systems],
      parts: parts.map(({ id, name, system, path: keys }, index) => ({
        id,
        index,
        name,
        system,
        bounds: geometry.bounds[index],
        path: keys,
      })),
    };
    const json = Buffer.from(`${JSON.stringify(catalog)}\n`);
    const validated = await validateHero(glb, json, io, geometry);
    if (geometry.triangles !== allocation.achieved + modelled.triangles - bakeReport.droppedDegenerate)
      throw new Error('Packed hero triangle count differs from the simplification and bake reports.');
    const tools = [
      '@gltf-transform/core',
      '@gltf-transform/extensions',
      '@gltf-transform/functions',
      'meshoptimizer',
      'gltf-validator',
      'ajv',
    ];
    const report = {
      sourceSha256,
      parts: { total: parts.length, moving, static: parts.length - moving },
      registration: { ...registration, matrix: Array.from(registration.matrix) },
      palette: {
        lowConfidenceMeshes: lowConfidence.length,
        lowConfidenceTriangles,
        lowConfidenceShare: lowConfidenceTriangles / totalTriangles,
      },
      triangles: {
        source: totalTriangles,
        target: TRIANGLE_BUDGET,
        achieved: geometry.triangles,
        simplified: allocation.achieved,
        modelled: modelled.triangles,
        droppedDegenerate: bakeReport.droppedDegenerate,
        buckets: allocation.buckets,
        slots: Object.fromEntries(
          Object.entries(sourceBySlot).map(([slot, count]) => [
            slot,
            { source: count, achieved: geometry.trianglesBySlot[slot] ?? 0 },
          ]),
        ),
      },
      allocationPasses: allocation.passes,
      bytes: { glb: glb.length, catalog: json.length, total: glb.length + json.length },
      tools: {
        node: process.versions.node,
        ...Object.fromEntries(await Promise.all(tools.map(async name => [name, await packageVersion(name)]))),
        validator: validated.validatorVersion,
      },
    };
    const reportFormat = await resolveConfig(fileURLToPath(import.meta.url));
    const reportText = await format(JSON.stringify(report, null, 2), { ...reportFormat, parser: 'json' });
    await Promise.all([writeFile(jsonFile, json), writeFile(stagedReport, reportText)]);
    if (sourceSha256 !== (await hashSource(source))) throw new Error('Hero source SHA-256 changed during the build.');

    const manifestPath = path.join(stagedRuntime, 'manifest.json');
    await copyFile(path.join(web, runtime, 'manifest.json'), manifestPath);
    for (const file of ['hero.glb', 'hero-parts.json']) {
      await upsertManifest({ manifestPath, file: `${runtime}/${file}`, origin });
    }
    try {
      await publish(work, [
        [glbFile, path.join(web, runtime, 'hero.glb')],
        [jsonFile, path.join(web, runtime, 'hero-parts.json')],
        [stagedReport, reportFile],
        [manifestPath, path.join(web, runtime, 'manifest.json')],
      ]);
    } catch (error) {
      keepBackups = error instanceof AggregateError;
      throw error;
    }
    return report;
  } finally {
    try {
      if (work && !keepBackups) await rm(work, { recursive: true, force: true });
    } finally {
      await lock.close();
      await rm(lockFile);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const start = performance.now();
  try {
    if (args.length > 1 || (args.length === 1 && args[0] !== '--accept-new-source')) {
      throw new Error('Usage: npm run hero --workspace @despiece/asset-pipeline -- [--accept-new-source].');
    }
    const report = await buildHero({ acceptNewSource: args.includes('--accept-new-source') });
    console.log(
      `Hero built in ${((performance.now() - start) / 1000).toFixed(2)} s: ${report.triangles.achieved} triangles in ${report.allocationPasses.length} passes, ${report.bytes.glb} GLB bytes, ${report.bytes.catalog} catalog bytes.`,
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = error.exitCode ?? 1;
  }
}
