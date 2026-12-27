import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * How a mail posted to a board's hook proves it came from the admin's own
 * Worker (email in): an HMAC-SHA256, with the board's signing secret, over
 * the time it was sent (seconds since 1970), a full stop and the body
 * exactly as sent. The time travels in `x-robis-timestamp`, the signature
 * as `sha256=<hex>` in `x-robis-signature`. A signature more than five
 * minutes from now either way is refused, so a copy of one cannot be sent
 * again later; within that time, the mail's own Message-ID stops a repeat.
 */

export const TIMESTAMP_HEADER = 'x-robis-timestamp';
export const SIGNATURE_HEADER = 'x-robis-signature';
/** How far a signature's time may be from now, either way. */
export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

/** The signature header's value for a body sent at `timestamp` (seconds). */
export function signMail(secret: string, timestamp: string, body: string): string {
  const hmac = createHmac('sha256', secret).update(`${timestamp}.`, 'utf8').update(body, 'utf8');
  return `sha256=${hmac.digest('hex')}`;
}

export type SignatureCheck = 'ok' | 'missing' | 'stale' | 'wrong';

/**
 * Whether the headers carry a signature of `body` with `secret`, made
 * within the tolerance of `nowSeconds`, compared in constant time.
 */
export function checkMailSignature(
  secret: string,
  headers: { timestamp: string | undefined; signature: string | undefined },
  body: string,
  nowSeconds: number,
): SignatureCheck {
  const { timestamp, signature } = headers;
  if (!timestamp || !signature) return 'missing';
  if (!/^\d{1,12}$/.test(timestamp)) return 'wrong';
  if (Math.abs(nowSeconds - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) return 'stale';
  const expected = Buffer.from(signMail(secret, timestamp, body), 'utf8');
  const given = Buffer.from(signature.trim(), 'utf8');
  if (given.length !== expected.length) return 'wrong';
  return timingSafeEqual(given, expected) ? 'ok' : 'wrong';
}
