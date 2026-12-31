import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { proofKeysFrom } from '@robis/api/proof-signing';
import { assembleYearbook } from '@robis/api/yearbook-assemble';
import {
  verifyYearbook,
  type YearbookCrypto,
  type YearbookFile,
  type YearbookReport,
} from '@robis/api/yearbook-verify';
import { CONTRIBUTION_CATEGORIES } from '@robis/shared';

/**
 * Yearbooks (X4), the parts that need no database: the files a yearbook
 * is made of, the check verify.html runs (the same functions, written into
 * its script), what passes, what fails, and that the pages load nothing
 * from anywhere.
 */

const SEED = Buffer.alloc(32, 3).toString('base64');
const OTHER_SEED = Buffer.alloc(32, 4).toString('base64');
const ISSUER = 'https://robis.example';
const signing = { keys: proofKeysFrom(SEED, ''), issuer: ISSUER };
const subtle = crypto.subtle as unknown as YearbookCrypto;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const content = {
  workspace: { name: 'Robotics <Club>', slug: 'robotics' },
  madeBy: 'Ada Admin',
  madeAt: '2026-12-29T10:00:00.000Z',
  period: { from: '2026-01-01', to: '2026-12-29' },
  boards: [
    {
      key: 'BOT',
      name: 'Build season',
      archived: false,
      columns: [
        {
          name: 'Done',
          issues: [
            {
              key: 'BOT-1',
              title: 'Wire the <script>alert(1)</script> arm',
              assignee: 'Ben',
              priority: 'HIGH',
              dueOn: '2026-03-01',
            },
          ],
        },
      ],
    },
  ],
  decisions: [
    {
      key: 'D-1',
      title: 'Use aluminium',
      status: 'decided',
      statement: 'We build the frame from aluminium.',
      rationale: 'Lighter.',
      confidence: 'high',
      owner: 'Ada Admin',
      decidedAt: '2026-02-01T09:00:00.000Z',
      dissent: [
        {
          kind: 'objection',
          author: 'Ben',
          body: 'Steel is cheaper.',
          at: '2026-02-01T10:00:00.000Z',
        },
      ],
      options: [
        { label: 'Aluminium', chosen: true, reason: null },
        { label: 'Steel', chosen: false, reason: 'Heavy' },
      ],
    },
  ],
  minutes: [],
  events: [
    {
      title: 'Bake <b>sale</b>',
      heldOn: '2026-03-14',
      place: null,
      shifts: 1,
      places: 4,
      taken: 0,
      hoursCredited: 0,
    },
    {
      title: 'Food bank morning',
      heldOn: '2026-11-07',
      place: 'St Mary’s hall',
      shifts: 2,
      places: 5,
      taken: 3,
      hoursCredited: 4.5,
    },
  ],
  proofs: [],
  contributions: [
    {
      person: 'Ben',
      categories: CONTRIBUTION_CATEGORIES.map((category) => ({
        category,
        count: category === 'finished' ? 12 : null,
        fewerThanTen: category !== 'finished',
      })),
    },
  ],
};

const filesOf = (made: { name: string; data: Uint8Array }[], folder = 'robotics-yearbook') =>
  made.map((entry): YearbookFile => ({ path: `${folder}/${entry.name}`, bytes: entry.data }));

const yearbook = () => filesOf(assembleYearbook(content, signing));
const text = (files: YearbookFile[], name: string) =>
  decoder.decode(files.find((file) => file.path.endsWith(`/${name}`))!.bytes);

/** The same files with one of them replaced. */
const withFile = (files: YearbookFile[], name: string, bytes: Uint8Array) =>
  files.map((file) => (file.path.endsWith(`/${name}`) ? { ...file, bytes } : file));

describe('a yearbook', () => {
  test('passes its own check, signed with the proof key it names', async () => {
    const files = yearbook();
    const report = await verifyYearbook(files, subtle);
    expect(report).toMatchObject({
      outcome: 'passed',
      signature: 'valid',
      changed: [],
      missing: [],
      extra: [],
      problem: null,
    });
    expect(report.keyId).toBe(signing.keys.signer!.keyId);
    // Every file but the manifest and its signature is on the list.
    expect(report.matched).toBe(files.length - 2);
    const names = files.map((file) => file.path.split('/')[1]).sort();
    expect(names).toEqual([
      'README.txt',
      'boards.html',
      'contributions.html',
      'decisions.html',
      'events.html',
      'index.html',
      'manifest.json',
      'minutes.html',
      'proofs.html',
      'signature.json',
      'verify.html',
      'yearbook.json',
    ]);
  });

  test('fails when one byte of one file changes, and names the file', async () => {
    const files = yearbook();
    const page = encoder.encode(text(files, 'decisions.html').replace('aluminium.', 'steel.'));
    const report = await verifyYearbook(withFile(files, 'decisions.html', page), subtle);
    expect(report.outcome).toBe('failed');
    expect(report.changed).toEqual(['decisions.html']);
    // The signature over the list still holds: it is the file that changed.
    expect(report.signature).toBe('valid');
  });

  test('fails when a file is missing or one is added, but passes over .DS_Store', async () => {
    const files = yearbook();
    const missing = await verifyYearbook(
      files.filter((file) => !file.path.endsWith('/boards.html')),
      subtle,
    );
    expect(missing).toMatchObject({ outcome: 'failed', missing: ['boards.html'] });
    const added = await verifyYearbook(
      [...files, { path: 'robotics-yearbook/decisions-2.html', bytes: encoder.encode('<p>') }],
      subtle,
    );
    expect(added).toMatchObject({ outcome: 'failed', extra: ['decisions-2.html'] });
    const finder = await verifyYearbook(
      [...files, { path: 'robotics-yearbook/.DS_Store', bytes: new Uint8Array([0]) }],
      subtle,
    );
    expect(finder.outcome).toBe('passed');
  });

  test('fails when the list is edited to match an edited file', async () => {
    const files = yearbook();
    const page = encoder.encode(text(files, 'index.html').replace('Ada Admin', 'Eve'));
    const sha = createHash('sha256').update(page).digest('hex');
    const manifest = JSON.parse(text(files, 'manifest.json'));
    for (const entry of manifest.files) if (entry.path === 'index.html') entry.sha256 = sha;
    const edited = withFile(
      withFile(files, 'index.html', page),
      'manifest.json',
      encoder.encode(JSON.stringify(manifest, null, 2)),
    );
    const report = await verifyYearbook(edited, subtle);
    expect(report).toMatchObject({ outcome: 'failed', signature: 'invalid', changed: [] });
  });

  test('fails when re-signed with another key under the first key’s id', async () => {
    const files = yearbook();
    const forged = filesOf(
      assembleYearbook(content, { keys: proofKeysFrom(OTHER_SEED, ''), issuer: ISSUER }),
    );
    const signature = JSON.parse(text(forged, 'signature.json'));
    signature.keyId = signing.keys.signer!.keyId;
    const report = await verifyYearbook(
      withFile(forged, 'signature.json', encoder.encode(JSON.stringify(signature))),
      subtle,
    );
    expect(report.signature).toBe('invalid');
    expect(report.outcome).toBe('failed');
    // Re-signed honestly with another key, it passes, and names that key:
    // which is why the page says to compare the key id with the site's list.
    const honest = await verifyYearbook(forged, subtle);
    expect(honest.outcome).toBe('passed');
    expect(honest.keyId).not.toBe(signing.keys.signer!.keyId);
    expect(files).toHaveLength(forged.length);
  });

  test('without a signing key is made unsigned, and checks as files only', async () => {
    const files = filesOf(
      assembleYearbook(content, { keys: proofKeysFrom('', ''), issuer: ISSUER }),
    );
    expect(JSON.parse(text(files, 'signature.json'))).toMatchObject({
      signature: null,
      keyId: null,
    });
    const report = await verifyYearbook(files, subtle);
    expect(report).toMatchObject({ outcome: 'files-only', signature: 'unsigned' });
  });

  test('in a browser with no Ed25519 still checks every hash, and says so', async () => {
    const noEd25519: YearbookCrypto = {
      digest: (algorithm, data) => subtle.digest(algorithm, data),
      importKey: () => Promise.reject(new DOMException('Unrecognized name', 'NotSupportedError')),
      verify: () => Promise.reject(new Error('not reached')),
    };
    const files = yearbook();
    expect(await verifyYearbook(files, noEd25519)).toMatchObject({
      outcome: 'files-only',
      signature: 'unsupported',
    });
    const page = encoder.encode(`${text(files, 'boards.html')} `);
    expect((await verifyYearbook(withFile(files, 'boards.html', page), noEd25519)).outcome).toBe(
      'failed',
    );
  });

  test('fails plainly with no manifest, or one that is not a yearbook’s', async () => {
    const files = yearbook().filter((file) => !file.path.endsWith('/manifest.json'));
    expect(await verifyYearbook(files, subtle)).toMatchObject({
      outcome: 'failed',
      problem: 'no-manifest',
    });
    const other = withFile(
      yearbook(),
      'manifest.json',
      encoder.encode('{"format":"robis-export"}'),
    );
    expect((await verifyYearbook(other, subtle)).problem).toBe('bad-manifest');
  });

  test('lists each sign-up event held, oldest first, as totals', () => {
    const page = text(yearbook(), 'events.html');
    const rows = [...page.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) => row[1]);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toContain('Bake &lt;b&gt;sale&lt;/b&gt;');
    expect(rows[1]).toContain('14 March 2026');
    expect(rows[1]).toContain('0 of 4');
    expect(rows[2]).toContain('Food bank morning');
    expect(rows[2]).toContain('7 November 2026');
    expect(rows[2]).toContain('St Mary’s hall');
    expect(rows[2]).toContain('3 of 5');
    expect(rows[2]).toContain('4.5');
    expect(page).not.toContain('<b>sale');
    expect(text(yearbook(), 'index.html')).toContain('href="events.html"');
  });

  test('with no sign-up events held, the events page says so', () => {
    const files = filesOf(assembleYearbook({ ...content, events: [] }, signing));
    const page = text(files, 'events.html');
    expect(page).toContain('No sign-up events held in this period.');
    expect(page).not.toContain('<table');
  });

  test('files given loose, with no folder, check the same', async () => {
    const loose = assembleYearbook(content, signing).map((entry) => ({
      path: entry.name,
      bytes: entry.data,
    }));
    expect((await verifyYearbook(loose, subtle)).outcome).toBe('passed');
  });
});

/** verify.html's one script, imported as a module, with what it declares. */
async function pageCheck(files: YearbookFile[]) {
  const html = text(files, 'verify.html');
  const script = /<script>([\s\S]*)<\/script>/.exec(html)![1]!;
  const dir = mkdtempSync(join(tmpdir(), 'robis-yearbook-'));
  const path = join(dir, 'verify.mjs');
  writeFileSync(path, `${script}\nexport { verifyYearbook };\n`);
  const loaded = (await import(path)) as {
    verifyYearbook: (files: YearbookFile[], subtle: YearbookCrypto) => Promise<YearbookReport>;
  };
  return { html, script, verify: loaded.verifyYearbook };
}

describe('verify.html', () => {
  test('runs the same check: it passes the yearbook and fails an edited file', async () => {
    const files = yearbook();
    const { verify } = await pageCheck(files);
    expect((await verify(files, subtle)).outcome).toBe('passed');
    const page = encoder.encode(text(files, 'minutes.html').replace('minutes', 'minute'));
    const edited = await verify(withFile(files, 'minutes.html', page), subtle);
    expect(edited).toMatchObject({ outcome: 'failed', changed: ['minutes.html'] });
  });

  test('allows only its own script and style, by hash, and loads nothing', async () => {
    const files = yearbook();
    const { html, script } = await pageCheck(files);
    const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1]!;
    const hash = createHash('sha256').update(script, 'utf8').digest('base64');
    expect(policy).toContain(`script-src 'sha256-${hash}'`);
    expect(policy).toContain("default-src 'none'");
    expect(html).toContain('webkitdirectory');
    for (const file of files.filter((f) => f.path.endsWith('.html'))) {
      const page = decoder.decode(file.bytes);
      expect(page).not.toMatch(/\b(src|srcset)=/);
      expect(page).not.toContain('<link');
      expect(page).not.toContain('@import');
      expect(page).not.toMatch(/url\(/);
      // Links go to the yearbook's own pages only.
      for (const [, href] of page.matchAll(/href="([^"]*)"/g))
        expect(href).toMatch(/^[a-z]+\.html$/);
      if (!file.path.endsWith('/verify.html')) {
        expect(page).not.toContain('<script');
        expect(page).toContain("script-src 'none'");
      }
    }
  });

  test('escapes what people wrote', () => {
    const files = yearbook();
    expect(text(files, 'boards.html')).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(text(files, 'boards.html')).not.toContain('<script>alert(1)');
    expect(text(files, 'index.html')).toContain('Robotics &lt;Club&gt; annual archive');
  });
});
