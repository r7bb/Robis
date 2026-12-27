import { createHash, createHmac, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import { CHAT_SIGNATURE_TOLERANCE_S, type ChatProvider } from '@robis/shared';

/**
 * Whether a command really came from the workspace's own Slack or Discord
 * app, and recently. Everything that arrives is treated as hostile until
 * this says otherwise: the signature is checked over the exact bytes sent,
 * in constant time, and a time more than five minutes from ours is refused,
 * so a request caught on the wire cannot be sent again later. (Within the
 * five minutes, the route refuses a request it has already seen.)
 */

export type Verdict = 'ok' | 'bad signature' | 'stale';

/**
 * What a request is remembered by, to refuse it a second time: the app,
 * the workspace, the signed time and the exact bytes, never the signature.
 * A signature can be written more than one way (Discord's hexadecimal in
 * capitals or not) and still check out, so keying on it would let the same
 * request through twice.
 */
export function replayKey(
  provider: ChatProvider,
  workspaceId: string,
  timestamp: string,
  body: Buffer,
): string {
  return createHash('sha256')
    .update(`${provider}\n${workspaceId}\n${timestamp}\n`)
    .update(body)
    .digest('base64url');
}

/** Slack's v0 signature: HMAC-SHA256 with the signing secret over "v0:<timestamp>:<body>". */
export function slackSignature(secret: string, timestamp: string, body: Buffer | string): string {
  const mac = createHmac('sha256', secret);
  mac.update(`v0:${timestamp}:`);
  mac.update(body);
  return `v0=${mac.digest('hex')}`;
}

/** A time in whole seconds since 1970 within the tolerance of `now`, in milliseconds. */
export function isFresh(timestamp: string, now: number): boolean {
  if (!/^\d{1,12}$/.test(timestamp)) return false;
  return Math.abs(now / 1000 - Number(timestamp)) <= CHAT_SIGNATURE_TOLERANCE_S;
}

export function verifySlack(request: {
  secret: string;
  timestamp: string | undefined;
  signature: string | undefined;
  body: Buffer;
  now?: number;
}): Verdict {
  const timestamp = request.timestamp ?? '';
  const given = Buffer.from(request.signature ?? '');
  const expected = Buffer.from(slackSignature(request.secret, timestamp, request.body));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return 'bad signature';
  }
  return isFresh(timestamp, request.now ?? Date.now()) ? 'ok' : 'stale';
}

/** The DER header of an Ed25519 public key (RFC 8410), before its 32 raw bytes. */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/**
 * Discord's signature: Ed25519 by the application's key over the timestamp
 * followed by the body, checked with its public key. Verification is
 * constant time by construction; a key or signature of the wrong shape is
 * simply a bad signature.
 */
export function verifyDiscord(request: {
  publicKey: string;
  timestamp: string | undefined;
  signature: string | undefined;
  body: Buffer;
  now?: number;
}): Verdict {
  const timestamp = request.timestamp ?? '';
  const signature = request.signature ?? '';
  if (!/^[0-9a-fA-F]{128}$/.test(signature) || !/^[0-9a-fA-F]{64}$/.test(request.publicKey)) {
    return 'bad signature';
  }
  let valid = false;
  try {
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(request.publicKey, 'hex')]),
      format: 'der',
      type: 'spki',
    });
    valid = verify(
      null,
      Buffer.concat([Buffer.from(timestamp), request.body]),
      key,
      Buffer.from(signature, 'hex'),
    );
  } catch {
    valid = false;
  }
  if (!valid) return 'bad signature';
  return isFresh(timestamp, request.now ?? Date.now()) ? 'ok' : 'stale';
}
