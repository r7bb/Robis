import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Secrets added to Robis after a server's env file was first written reach
 * it on the next start (scripts/deploy/secrets.sh, add_missing_secrets):
 * appended once, never read out, changed or printed. Run against throwaway
 * files, never a real env file.
 */

const dir = mkdtempSync(join(tmpdir(), 'robis-secrets-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function addMissing(file: string) {
  return Bun.spawnSync([
    'sh',
    '-c',
    `. scripts/deploy/secrets.sh && add_missing_secrets "$1"`,
    'sh',
    file,
  ]);
}

const seedLine = /^PROOF_SIGNING_KEY='([A-Za-z0-9+/]{43}=)'$/m;

describe('a missing signing key for proof of work pages', () => {
  test('is added to an env file that has none, as a 32 byte seed, and nothing is printed', () => {
    const file = join(dir, 'old.env');
    writeFileSync(file, "DB_OWNER_PASSWORD='x'\n", { mode: 0o600 });
    const run = addMissing(file);
    expect(run.exitCode).toBe(0);
    expect(run.stdout.toString()).toBe('');
    const text = readFileSync(file, 'utf8');
    expect(text.startsWith("DB_OWNER_PASSWORD='x'\n")).toBe(true);
    const seed = text.match(seedLine)?.[1] ?? '';
    expect(Buffer.from(seed, 'base64').length).toBe(32);
    expect(statSync(file).mode & 0o077).toBe(0);
  });

  test('is left alone when the file already has one', () => {
    const file = join(dir, 'kept.env');
    const before = "DB_OWNER_PASSWORD='x'\nPROOF_SIGNING_KEY='kept'\n";
    writeFileSync(file, before, { mode: 0o600 });
    expect(addMissing(file).exitCode).toBe(0);
    expect(addMissing(file).exitCode).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  test('a new env file is written with one, and every start adds one where missing', () => {
    const secrets = readFileSync('scripts/deploy/secrets.sh', 'utf8');
    expect(secrets).toContain('PROOF_SIGNING_KEY=$proof_key');
    const tunnel = readFileSync('scripts/deploy/tunnel.sh', 'utf8');
    const start = tunnel.slice(tunnel.indexOf('\nstart() {'));
    expect(start.indexOf('add_missing_secrets "$ENV_FILE"')).toBeGreaterThan(0);
    expect(start.indexOf('add_missing_secrets "$ENV_FILE"')).toBeLessThan(
      start.indexOf('compose up'),
    );
  });
});
