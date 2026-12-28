import {
  createHash,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
  sign,
  verify,
} from 'node:crypto';
import { PROOF_ALGORITHM } from '@robis/shared';

/**
 * The keys that sign proof of work summaries: Ed25519, through node:crypto
 * alone. The server holds one private key (`PROOF_SIGNING_KEY`, a 32 byte
 * seed) and lists its public half, with any retired public keys
 * (`PROOF_RETIRED_KEYS`), by key id, so anyone can check a file without
 * asking Robis and pages signed before a rotation still check.
 */

/** The DER that wraps a raw 32 byte Ed25519 seed as PKCS #8 (RFC 8410). */
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const RAW_KEY_BYTES = 32;
const SIGNATURE_BYTES = 64;
const KEY_ID_HEX = 16;

export type PublicProofKey = {
  keyId: string;
  /** The 32 raw bytes. */
  raw: Buffer;
  key: KeyObject;
  current: boolean;
  /** A retired key checks only files published up to this instant; null for no end. */
  notAfter: Date | null;
};

export type ProofKeys = {
  /** The key new summaries are signed with; null when publishing is off. */
  signer: { keyId: string; key: KeyObject } | null;
  /** Every key a file may name: the current one first, then the retired. */
  known: readonly PublicProofKey[];
};

/** 32 bytes from base64 or base64url, or null for anything else. */
function rawKeyBytes(text: string): Buffer | null {
  const trimmed = text.trim();
  if (!/^[A-Za-z0-9+/_-]{43}=?$/.test(trimmed)) return null;
  const bytes = Buffer.from(trimmed.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return bytes.length === RAW_KEY_BYTES ? bytes : null;
}

/** A key's id: the first 16 hex digits of SHA-256 over its raw public bytes. */
export function proofKeyIdOf(raw: Buffer): string {
  return createHash('sha256').update(raw).digest('hex').slice(0, KEY_ID_HEX);
}

function publicKeyOfRaw(raw: Buffer): KeyObject {
  return createPublicKey({
    key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') },
    format: 'jwk',
  });
}

function rawOfPublicKey(key: KeyObject): Buffer {
  const { x } = key.export({ format: 'jwk' });
  if (!x) throw new Error('Not an Ed25519 public key');
  return Buffer.from(x, 'base64url');
}

/** A private key from its 32 byte seed, or null when the text is not one. */
export function signingKeyOf(seedText: string): KeyObject | null {
  const seed = rawKeyBytes(seedText);
  if (!seed) return null;
  return createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8',
  });
}

/** An ISO 8601 instant with a zone, or null. */
function instantOf(text: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(text)) return null;
  const at = new Date(text);
  return Number.isNaN(at.getTime()) ? null : at;
}

/**
 * A retired public key from its 32 raw bytes, with an optional end
 * (`<key>@2027-03-01T00:00:00Z`), or null when the text is not one.
 */
function retiredKeyOf(text: string): PublicProofKey | null {
  const [keyText = '', endText, ...rest] = text.trim().split('@');
  if (rest.length > 0) return null;
  const raw = rawKeyBytes(keyText);
  if (!raw) return null;
  const notAfter = endText === undefined ? null : instantOf(endText.trim());
  if (endText !== undefined && !notAfter) return null;
  return { keyId: proofKeyIdOf(raw), raw, key: publicKeyOfRaw(raw), current: false, notAfter };
}

/**
 * The keys from the two settings, or why they cannot be used: a seed or a
 * retired key that is set but malformed stops the API at start-up rather
 * than turning every publish or check into an error later. No seed means
 * publishing is off; the retired keys still check older files.
 */
export function proofKeysFrom(signingSeed: string, retired: string): ProofKeys {
  const known: PublicProofKey[] = [];
  let signer: ProofKeys['signer'] = null;
  if (signingSeed.trim()) {
    const key = signingKeyOf(signingSeed);
    if (!key) {
      throw new Error(
        'PROOF_SIGNING_KEY must be a 32 byte Ed25519 seed in base64; make one with bun run proof:key.',
      );
    }
    const raw = rawOfPublicKey(createPublicKey(key));
    const keyId = proofKeyIdOf(raw);
    signer = { keyId, key };
    known.push({ keyId, raw, key: createPublicKey(key), current: true, notAfter: null });
  }
  for (const part of retired.split(',')) {
    if (!part.trim()) continue;
    const key = retiredKeyOf(part);
    if (!key) {
      throw new Error(
        'PROOF_RETIRED_KEYS must be Ed25519 public keys, 32 bytes of base64 each, comma separated, each with an optional @ and an ISO 8601 instant it checks files up to.',
      );
    }
    if (!known.some((found) => found.keyId === key.keyId)) known.push(key);
  }
  return { signer, known };
}

/** The signature over a summary's exact text, standard base64. */
export function signProofText(key: KeyObject, text: string): string {
  return sign(null, Buffer.from(text, 'utf8'), key).toString('base64');
}

export type ProofCheck =
  | { ok: true; keyId: string }
  | { ok: false; reason: 'unknown_key' | 'key_retired' | 'bad_signature' };

/**
 * Whether `text` is exactly what the key `keyId` signed. A retired key with
 * an end checks nothing that says it was published after it.
 */
export function checkProofText(
  keys: ProofKeys,
  text: string,
  keyId: string,
  signature: string,
  publishedAt: string,
): ProofCheck {
  const found = keys.known.find((candidate) => candidate.keyId === keyId);
  if (!found) return { ok: false, reason: 'unknown_key' };
  const at = new Date(publishedAt);
  if (found.notAfter && !(at.getTime() <= found.notAfter.getTime())) {
    return { ok: false, reason: 'key_retired' };
  }
  const bytes = Buffer.from(signature, 'base64');
  if (bytes.length !== SIGNATURE_BYTES) return { ok: false, reason: 'bad_signature' };
  return verify(null, Buffer.from(text, 'utf8'), found.key, bytes)
    ? { ok: true, keyId }
    : { ok: false, reason: 'bad_signature' };
}

/** The key list as `/.well-known/robis-proof-keys.json` serves it. */
export function proofKeysDocument(keys: ProofKeys, issuer: string) {
  return {
    issuer,
    keys: keys.known.map((key) => ({
      keyId: key.keyId,
      algorithm: PROOF_ALGORITHM,
      publicKey: key.raw.toString('base64'),
      publicKeyPem: key.key.export({ type: 'spki', format: 'pem' }).toString(),
      current: key.current,
      notAfter: key.notAfter?.toISOString() ?? null,
    })),
  };
}
