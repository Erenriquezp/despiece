// Add or replace a runtime asset entry in apps/web/assets/runtime/manifest.json.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function upsertManifest({ manifestPath, file, origin }) {
  const appRoot = path.dirname(path.dirname(path.dirname(manifestPath)));
  const bytes = await readFile(path.join(appRoot, file));
  const entry = { file, origin, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.resources = [...manifest.resources.filter(item => item.file !== file), entry].sort((a, b) =>
    a.file.localeCompare(b.file),
  );
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { bytes: entry.bytes, sha256: entry.sha256 };
}
