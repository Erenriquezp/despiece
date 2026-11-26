import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

test('transmission mode changes close diagnosis and preserve independent saves', { timeout: 10000 }, async t => {
  // VM flags apply only to the isolated integration fixture, never to the app.
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--experimental-vm-modules', fileURLToPath(new URL('./fixtures/transmission-session.mjs', import.meta.url))],
    { timeout: 8000 },
  );
  t.diagnostic(stdout.trim());
});
