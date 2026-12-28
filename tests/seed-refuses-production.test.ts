import { expect, test } from 'bun:test';
import { join } from 'node:path';

/**
 * The seed is demo data with a public password. In production it refuses
 * in so many words, before any other setting is read, so a missing web
 * address cannot hide the real reason (review of the demo data, LOW 1).
 */
test('db:seed refuses production first, whatever else is missing', () => {
  const run = Bun.spawnSync({
    cmd: [process.execPath, '--no-env-file', join(import.meta.dir, '..', 'scripts/db/seed.ts')],
    env: { PATH: process.env.PATH ?? '', NODE_ENV: 'production' },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  expect(run.exitCode).not.toBe(0);
  expect(run.stderr.toString()).toContain('db:seed refuses to run with NODE_ENV=production.');
  expect(run.stderr.toString()).not.toContain('WEB_ORIGIN');
});
