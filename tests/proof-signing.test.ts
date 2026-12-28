import { describe, expect, test } from 'bun:test';
import { createPublicKey, verify } from 'node:crypto';
import { loadEnv } from '@robis/api/env';
import {
  checkProofText,
  proofKeyIdOf,
  proofKeysDocument,
  proofKeysFrom,
  signProofText,
} from '@robis/api/proof-signing';
import { loggableUrl } from '@robis/api/tracing';
import {
  canonicalJson,
  isCanonicalJson,
  PROOF_KEY_ID,
  type ProofSummary,
  proofCategoriesOf,
  proofFileName,
  proofSignedText,
  proofSourceOf,
  withoutBidi,
} from '@robis/shared';

/**
 * Proof of work pages, the parts that need no database: the canonical JSON
 * a summary is signed as, Ed25519 signing and checking through node:crypto,
 * keys that rotate, and a summary built from a record as counts alone.
 */

const SEED_A = Buffer.alloc(32, 1).toString('base64');
const SEED_B = Buffer.alloc(32, 2).toString('base64');
/** When the test summary says it was published. */
const AT = '2026-12-01T09:00:00.000Z';

function publicOf(seed: string): string {
  return proofKeysFrom(seed, '').known[0]!.raw.toString('base64');
}

const SUMMARY: ProofSummary = {
  format: 'robis-proof',
  version: 1,
  issuer: 'https://robis.example',
  slug: 'AAAAAAAAAAAAAAAAAAAAAA',
  person: { name: 'Ada Lovelace', username: 'ada' },
  workspace: { name: 'Course team 4', members: 5 },
  period: { from: '2026-11-01', to: '2026-11-30', timeZone: 'Europe/London' },
  categories: [{ category: 'finished', count: 12, minutes: null, source: 'audit_trail' }],
  publishedAt: '2026-12-01T09:00:00.000Z',
};

describe('canonical JSON', () => {
  test('keys in order at every depth, no whitespace, undefined fields left out', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: null, y: 'x' }], c: true }, e: undefined })).toBe(
      '{"a":{"c":true,"d":[3,{"y":"x","z":null}]},"b":1}',
    );
  });

  test('keys sort by UTF-16 code units, as RFC 8785 does, not by locale', () => {
    expect(canonicalJson({ b: 1, B: 2, a: 3, é: 4, '\u{1F600}': 5, '\uFB01': 6 })).toBe(
      '{"B":2,"a":3,"b":1,"é":4,"\u{1F600}":5,"\uFB01":6}',
    );
  });

  test('strings are escaped as JSON.stringify escapes them', () => {
    expect(canonicalJson({ q: 'say "hi"\n\u0001' })).toBe('{"q":"say \\"hi\\"\\n\\u0001"}');
  });

  test('the same summary gives the same text whatever order its keys came in', () => {
    const reversed = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(reversed);
      if (typeof value !== 'object' || value === null) return value;
      return Object.fromEntries(
        Object.entries(value)
          .reverse()
          .map(([key, field]) => [key, reversed(field)]),
      );
    };
    const shuffled = reversed(SUMMARY);
    expect(JSON.stringify(shuffled)).not.toBe(JSON.stringify(SUMMARY));
    expect(proofSignedText(shuffled as ProofSummary)).toBe(proofSignedText(SUMMARY));
  });

  test('a text is canonical only when it is exactly the canonical form', () => {
    const text = proofSignedText(SUMMARY);
    expect(isCanonicalJson(text)).toBe(true);
    expect(isCanonicalJson(JSON.stringify(SUMMARY, null, 2))).toBe(false);
    expect(isCanonicalJson(`${text} `)).toBe(false);
    expect(isCanonicalJson('not json')).toBe(false);
  });
});

describe('signing and checking', () => {
  const keys = proofKeysFrom(SEED_A, '');
  const keyId = keys.signer!.keyId;
  const text = proofSignedText(SUMMARY);
  const signature = signProofText(keys.signer!.key, text);

  test('a key id is 16 hex digits of SHA-256 over the public key, the same every time', () => {
    expect(keyId).toMatch(PROOF_KEY_ID);
    expect(proofKeyIdOf(keys.known[0]!.raw)).toBe(keyId);
    expect(proofKeysFrom(SEED_A, '').signer!.keyId).toBe(keyId);
    expect(proofKeysFrom(SEED_B, '').signer!.keyId).not.toBe(keyId);
  });

  test('an Ed25519 signature is 64 bytes and checks against the summary as signed', () => {
    expect(Buffer.from(signature, 'base64')).toHaveLength(64);
    expect(checkProofText(keys, text, keyId, signature, AT)).toEqual({ ok: true, keyId });
  });

  test('anyone can check it with node:crypto and the published PEM alone', () => {
    const [listed] = proofKeysDocument(keys, 'https://robis.example').keys;
    const ok = verify(
      null,
      Buffer.from(text, 'utf8'),
      createPublicKey(listed!.publicKeyPem),
      Buffer.from(signature, 'base64'),
    );
    expect(ok).toBe(true);
  });

  test('a changed summary fails, even by one count', () => {
    const tampered = text.replace('"count":12', '"count":13');
    expect(tampered).not.toBe(text);
    expect(checkProofText(keys, tampered, keyId, signature, AT)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  test('a signature made by another key, or cut short, fails', () => {
    const other = proofKeysFrom(SEED_B, '');
    const forged = signProofText(other.signer!.key, text);
    expect(checkProofText(keys, text, keyId, forged, AT).ok).toBe(false);
    expect(checkProofText(keys, text, keyId, signature.slice(0, 40), AT)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  test('a key id the server does not list is unknown, not a bad signature', () => {
    expect(checkProofText(keys, text, '0123456789abcdef', signature, AT)).toEqual({
      ok: false,
      reason: 'unknown_key',
    });
  });

  test('after a rotation the retired key still checks its pages and signs nothing new', () => {
    const rotated = proofKeysFrom(SEED_B, publicOf(SEED_A));
    expect(rotated.signer!.keyId).not.toBe(keyId);
    expect(checkProofText(rotated, text, keyId, signature, AT)).toEqual({ ok: true, keyId });
    const listed = proofKeysDocument(rotated, 'https://robis.example').keys;
    expect(listed.map((key) => [key.keyId, key.current])).toEqual([
      [rotated.signer!.keyId, true],
      [keyId, false],
    ]);
  });

  test('a retired key with an end date checks files published up to it, and refuses later ones', () => {
    const until = proofKeysFrom(SEED_B, `${publicOf(SEED_A)}@2026-12-01T09:00:00Z`);
    expect(checkProofText(until, text, keyId, signature, AT)).toEqual({ ok: true, keyId });
    expect(checkProofText(until, text, keyId, signature, '2026-12-01T09:00:01.000Z')).toEqual({
      ok: false,
      reason: 'key_retired',
    });
    const listed = proofKeysDocument(until, 'https://robis.example').keys[1]!;
    expect(listed.notAfter).toBe('2026-12-01T09:00:00.000Z');
    expect(proofKeysDocument(until, 'https://robis.example').keys[0]!.notAfter).toBeNull();
  });

  test('a key list names each key once, with its raw bytes and PEM', () => {
    const doc = proofKeysDocument(proofKeysFrom(SEED_A, publicOf(SEED_A)), 'https://robis.example');
    expect(doc.issuer).toBe('https://robis.example');
    expect(doc.keys).toHaveLength(1);
    expect(Buffer.from(doc.keys[0]!.publicKey, 'base64')).toHaveLength(32);
    expect(doc.keys[0]!.publicKeyPem).toStartWith('-----BEGIN PUBLIC KEY-----');
    expect(doc.keys[0]!.algorithm).toBe('Ed25519');
  });
});

describe('the settings', () => {
  test('no seed: publishing is off, retired keys still check', () => {
    expect(proofKeysFrom('', '').signer).toBeNull();
    expect(proofKeysFrom('', publicOf(SEED_A)).known).toHaveLength(1);
  });

  test('base64url seeds work as well as base64', () => {
    const url = Buffer.alloc(32, 1).toString('base64url');
    expect(proofKeysFrom(url, '').signer!.keyId).toBe(proofKeysFrom(SEED_A, '').signer!.keyId);
  });

  test('a malformed seed or retired key stops the API at start-up, saying which', () => {
    const base = {
      DATABASE_URL: 'postgres://x',
      NODE_ENV: 'test',
      WEB_ORIGIN: 'http://localhost:3000',
    };
    expect(() =>
      loadEnv({ ...base, PROOF_SIGNING_KEY: 'too-short' } as unknown as NodeJS.ProcessEnv),
    ).toThrow('PROOF_SIGNING_KEY');
    expect(() =>
      loadEnv({
        ...base,
        PROOF_RETIRED_KEYS: `${publicOf(SEED_A)},nope`,
      } as unknown as NodeJS.ProcessEnv),
    ).toThrow('PROOF_RETIRED_KEYS');
    expect(() =>
      loadEnv({
        ...base,
        PROOF_RETIRED_KEYS: `${publicOf(SEED_A)}@not-a-date`,
      } as unknown as NodeJS.ProcessEnv),
    ).toThrow('PROOF_RETIRED_KEYS');
    expect(() =>
      loadEnv({ ...base, PROOF_SIGNING_KEY: SEED_A } as unknown as NodeJS.ProcessEnv),
    ).not.toThrow();
  });
});

describe('a summary from a record', () => {
  const item = (minutes: number | null = null) => ({ minutes });

  test('below the ten rule the count is the list’s length; from it, the figure', () => {
    const categories = proofCategoriesOf([
      { category: 'finished', count: null, items: [item(), item(), item()], total: null },
      {
        category: 'filed',
        count: 140,
        items: Array.from({ length: 100 }, () => item()),
        total: null,
      },
    ]);
    expect(categories).toEqual([
      { category: 'finished', count: 3, minutes: null, source: 'audit_trail' },
      { category: 'filed', count: 140, minutes: null, source: 'audit_trail' },
    ]);
  });

  test('time logged carries its minutes, from the total or the entries', () => {
    expect(
      proofCategoriesOf([
        { category: 'time', count: null, items: [item(30), item(45)], total: null },
      ]),
    ).toEqual([{ category: 'time', count: 2, minutes: 75, source: 'editable' }]);
    expect(
      proofCategoriesOf([{ category: 'time', count: 12, items: [], total: { minutes: 600 } }])[0]!
        .minutes,
    ).toBe(600);
  });

  test('direction controls are taken out of names, other letters kept', () => {
    expect(
      withoutBidi('\u202Aa\u202Bb\u202Cc\u202Dd\u202Ee\u2066f\u2067g\u2068h\u2069i\u200Ej\u200Fk'),
    ).toBe('abcdefghijk');
    expect(withoutBidi('Zoë 李 مريم')).toBe('Zoë 李 مريم');
  });

  test('the badge follows where the category comes from', () => {
    expect(proofSourceOf('decisions')).toBe('audit_trail');
    expect(proofSourceOf('documents')).toBe('editable');
    expect(proofSourceOf('meetings')).toBe('editable');
  });

  test('a file is named for the person and the period in plain letters', () => {
    expect(proofFileName('Zoë O’Brien', '2026-11-01', '2026-11-30')).toBe(
      'robis-proof-zoe-o-brien-2026-11-01-to-2026-11-30.json',
    );
  });

  test('a page’s address is kept out of the logs; the check route is not an address', () => {
    expect(loggableUrl('/public/proofs/AAAAAAAAAAAAAAAAAAAAAA')).toBe('/public/proofs/[slug]');
    expect(loggableUrl('/public/proofs/check-AAAAAAAAAAAAAAAA')).toBe('/public/proofs/[slug]');
    expect(loggableUrl('/public/proofs/check')).toBe('/public/proofs/check');
  });
});
