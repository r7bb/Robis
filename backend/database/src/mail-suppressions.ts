import { createHmac } from 'node:crypto';
import type { MailStopReason } from '@robis/shared';
import { desc, inArray, sql } from 'drizzle-orm';
import { type AuditKeyring, auditKeyring } from './audit-keys.ts';
import type { Executor } from './index.ts';
import { mailSuppressions } from './schema.ts';

/**
 * Addresses Robis no longer mails (bounces and complaints).
 *
 * Kept by a keyed fingerprint, never by the address: an HMAC-SHA256 of the
 * address, trimmed and lowercased, under a key made for this purpose alone
 * from the audit trail's keys (`AUDIT_HMAC_KEYS`). Those are held outside
 * the database, set on the API and the worker in every deployment, and
 * rotated by adding a key while keeping the old ones; so a stop is looked
 * up under every key held and written under the current one, and rotating
 * forgets nothing until an old key is retired. A copy of the table alone
 * cannot be turned back into addresses, short of guessing each address and
 * holding the key.
 */

/** Tags the derived key, so it can never equal a hash made for anything else. */
const PURPOSE = 'robis-mail-suppression-v1';

/** As addresses are compared everywhere in Robis: trimmed and lowercased. */
export function normaliseAddress(address: string): string {
  return address.trim().toLowerCase();
}

const purposeKeys = new WeakMap<Buffer, Buffer>();

/** The key for these fingerprints, made from one of the audit keys. */
function purposeKeyOf(secret: Buffer): Buffer {
  let key = purposeKeys.get(secret);
  if (!key) {
    key = createHmac('sha256', secret).update(PURPOSE, 'utf8').digest();
    purposeKeys.set(secret, key);
  }
  return key;
}

/** One address's fingerprint under one audit key: 64 hex characters. */
export function mailAddressHash(secret: Buffer, address: string): string {
  return createHmac('sha256', purposeKeyOf(secret))
    .update(normaliseAddress(address), 'utf8')
    .digest('hex');
}

/** The address's fingerprint under the current key, and under every key held (current first). */
export function mailAddressHashes(
  address: string,
  keyring: AuditKeyring = auditKeyring(),
): { current: string; all: string[] } {
  const currentSecret = keyring.keys.get(keyring.currentId);
  if (!currentSecret) throw new Error(`audit key "${keyring.currentId}" is not configured`);
  const current = mailAddressHash(currentSecret, address);
  const others = [...keyring.keys]
    .filter(([id]) => id !== keyring.currentId)
    .map(([, secret]) => mailAddressHash(secret, address));
  return { current, all: [current, ...others] };
}

export type MailStop = { reason: MailStopReason; firstSeenAt: Date; lastSeenAt: Date };

/** Why mail to this address is stopped, and since when; null if it is not. One indexed read. */
export async function mailStopOf(db: Executor, address: string): Promise<MailStop | null> {
  const [row] = await db
    .select({
      reason: mailSuppressions.reason,
      firstSeenAt: mailSuppressions.firstSeenAt,
      lastSeenAt: mailSuppressions.lastSeenAt,
    })
    .from(mailSuppressions)
    .where(inArray(mailSuppressions.addressHash, mailAddressHashes(address).all))
    .orderBy(desc(mailSuppressions.lastSeenAt))
    .limit(1);
  return row ?? null;
}

/** Whether mail to this address is stopped. One indexed read, for every send. */
export async function isMailSuppressed(db: Executor, address: string): Promise<boolean> {
  const [row] = await db
    .select({ hash: mailSuppressions.addressHash })
    .from(mailSuppressions)
    .where(inArray(mailSuppressions.addressHash, mailAddressHashes(address).all))
    .limit(1);
  return row !== undefined;
}

/**
 * Stop mail to an address, as the provider reported at `at`. The same
 * report twice changes nothing: the first time seen keeps the earliest, the
 * last the latest, and the reason is the latest report's.
 */
export async function recordMailStop(
  db: Executor,
  address: string,
  reason: MailStopReason,
  at: Date,
): Promise<void> {
  const { current } = mailAddressHashes(address);
  await db
    .insert(mailSuppressions)
    .values({ addressHash: current, reason, firstSeenAt: at, lastSeenAt: at })
    .onConflictDoUpdate({
      target: mailSuppressions.addressHash,
      set: {
        reason: sql`case when excluded.last_seen_at >= ${mailSuppressions.lastSeenAt} then excluded.reason else ${mailSuppressions.reason} end`,
        firstSeenAt: sql`least(${mailSuppressions.firstSeenAt}, excluded.first_seen_at)`,
        lastSeenAt: sql`greatest(${mailSuppressions.lastSeenAt}, excluded.last_seen_at)`,
      },
    });
}

/** Mail to this address again: its stop is forgotten, under every key. True if there was one. */
export async function clearMailStop(db: Executor, address: string): Promise<boolean> {
  const removed = await db
    .delete(mailSuppressions)
    .where(inArray(mailSuppressions.addressHash, mailAddressHashes(address).all))
    .returning({ hash: mailSuppressions.addressHash });
  return removed.length > 0;
}
