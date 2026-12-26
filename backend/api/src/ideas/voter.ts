import { createHash } from 'node:crypto';

/**
 * A vote as it is kept: a hash of the page's secret salt, the idea and the
 * browser's random token. Without the salt, which never leaves the API, a
 * token cannot be tried against the table; with the idea in it, one
 * browser's votes on two ideas do not match each other. Nothing about the
 * person or their network goes in.
 */
export function voterHash(salt: string, ideaId: string, token: string): string {
  return createHash('sha256').update(`${salt}|${ideaId}|${token}`).digest('base64url');
}

/** A rate bucket for a network that never holds the network itself. */
export function networkBucket(network: string): string {
  return createHash('sha256').update(network).digest('base64url').slice(0, 22);
}
