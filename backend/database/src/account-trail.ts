import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, asc, desc, eq, gt, lt, sql } from 'drizzle-orm';
import { AUDIT_KEY_ID, auditKeyring } from './audit-keys.ts';
import type { Database, Executor, Tx } from './index.ts';
import { type AccountChangeMailPayload, queueAccountChangeMail } from './mail-jobs.ts';
import { accountEvents } from './schema.ts';

/**
 * Each account's own trail.
 *
 * Signing in, failing to, signing out, changing or resetting the password,
 * revoking sessions: the things a person wants to look back over when they
 * suspect someone else has been in their account. They belong to the person,
 * not to any workspace, so each account has its own chain, numbered from 1
 * and signed with the same keys as the workspace trail. The hashed text
 * starts with its own tag, so an account event can never pass as a
 * workspace event or the reverse.
 *
 * Deliberately little is kept: no address, no location, no device beyond
 * what the sessions list already shows. The trail says what happened and
 * when; the sessions page says where you are signed in now.
 */

export const ACCOUNT_EVENT_TYPES = [
  'auth.signed_in',
  'auth.sign_in_failed',
  'auth.signed_out',
  'auth.password_changed',
  'auth.password_reset',
  'auth.sessions_revoked',
  // One other session, signed out from the sessions list.
  'auth.session_revoked',
  'auth.username_changed',
  'auth.username_confirmed',
  'auth.terms_accepted',
  // Two-factor sign-in (C4).
  'auth.two_factor_enabled',
  'auth.two_factor_disabled',
  'auth.two_factor_failed',
  'auth.recovery_codes_replaced',
  'auth.recovery_code_used',
  // A sign-in from a new browser, and its owner saying it was not them (C4).
  'auth.new_device',
  'auth.not_me',
  // Passkeys (C4).
  'auth.passkey_added',
  'auth.passkey_removed',
  'auth.passkey_renamed',
  // Personal access tokens for the API (C7).
  'auth.token_created',
  'auth.token_revoked',
  // A copy of the account, downloaded by its holder.
  'auth.account_exported',
  // A move to a new email address: asked for, stopped, and made.
  'auth.email_change_asked',
  'auth.email_change_cancelled',
  'auth.email_changed',
  // A new profile picture over one already chosen (the first, at sign-up, is not recorded).
  'auth.picture_changed',
  // Another provider (Google, GitHub, a company's own sign-in) linked or unlinked.
  'auth.sign_in_linked',
  'auth.sign_in_unlinked',
  // An answer to course mode in a workspace (D5): yes or no, to which words.
  // Course mode is gone; kept so older events in someone's history still read.
  'auth.course_answered',
  // Mail asked for again, after a bounce or spam complaint had stopped it.
  'auth.mail_resumed',
] as const;

export type AccountEventType = (typeof ACCOUNT_EVENT_TYPES)[number];

/**
 * The changes to how an account signs in that its owner is also told of by
 * email, with a way back if it was not them: each one is a new way in, or
 * one fewer lock. Taking a way in away (a passkey removed, a token revoked)
 * is not mailed; nor is anything the owner only reads. A provider unlinked
 * is the exception: it can leave the account on one way in only.
 */
function changeMailOf(
  userId: string,
  change: AccountEventType,
  options: AccountEventOptions,
  at: Date,
): AccountChangeMailPayload {
  const name = options.payload?.name;
  return {
    userId: userId.toLowerCase(),
    change,
    at: at.toISOString(),
    name: typeof name === 'string' ? name : null,
  };
}

export const MAILED_ACCOUNT_CHANGES: ReadonlySet<AccountEventType> = new Set([
  'auth.password_changed',
  'auth.password_reset',
  'auth.two_factor_enabled',
  'auth.two_factor_disabled',
  'auth.recovery_codes_replaced',
  'auth.passkey_added',
  'auth.token_created',
  'auth.sign_in_linked',
  'auth.sign_in_unlinked',
]);

const HASH_TAG = 'acct-v1';
const SEPARATOR = '\x1f';
/** Advisory-lock namespace for account chains; workspace chains use 4242. */
const ACCOUNT_LOCK_NAMESPACE = 4243;
const LOCK_TIMEOUT = '5s';

type HashedFields = {
  userId: string;
  seq: number;
  eventType: string;
  payload: string;
  requestId: string | null;
  createdAt: Date;
  prevHash: string | null;
  keyId: string;
};

function accountHash(fields: HashedFields): string {
  const secret = auditKeyring().keys.get(fields.keyId);
  if (!secret) throw new Error(`audit key "${fields.keyId}" is not configured`);
  const parts = [
    HASH_TAG,
    fields.keyId,
    fields.prevHash ?? '',
    fields.userId,
    String(fields.seq),
    fields.eventType,
    fields.payload,
    fields.requestId ?? '',
    fields.createdAt.toISOString(),
  ];
  if (parts.some((part) => part.includes(SEPARATOR))) {
    throw new Error('account event field contains the field separator');
  }
  return createHmac('sha256', secret).update(parts.join(SEPARATOR), 'utf8').digest('hex');
}

export type AccountEventOptions = {
  payload?: Record<string, unknown>;
  requestId?: string | null;
  /**
   * Skip the write if an event of the same type was recorded this recently.
   * For failed sign-ins: anyone can cause one, and each would otherwise be a
   * permanent row in someone else's history.
   */
  coalesceWithinMs?: number;
};

/** Append one event to an account's chain, inside the caller's transaction. */
export async function recordAccountEvent(
  tx: Tx,
  userId: string,
  eventType: AccountEventType,
  options: AccountEventOptions = {},
) {
  const id = userId.toLowerCase();
  await tx.execute(sql.raw(`set local lock_timeout = '${LOCK_TIMEOUT}'`));
  await tx.execute(sql`select pg_advisory_xact_lock(${ACCOUNT_LOCK_NAMESPACE}, hashtext(${id}))`);

  if (options.coalesceWithinMs) {
    const [recent] = await tx
      .select({ id: accountEvents.id })
      .from(accountEvents)
      .where(
        and(
          eq(accountEvents.userId, id),
          eq(accountEvents.eventType, eventType),
          gt(accountEvents.createdAt, new Date(Date.now() - options.coalesceWithinMs)),
        ),
      )
      .limit(1);
    if (recent) return;
  }

  const [last] = await tx
    .select({ seq: accountEvents.seq, hash: accountEvents.hash })
    .from(accountEvents)
    .where(eq(accountEvents.userId, id))
    .orderBy(desc(accountEvents.seq))
    .limit(1);

  const fields: HashedFields = {
    userId: id,
    seq: (last?.seq ?? 0) + 1,
    eventType,
    payload: JSON.stringify(options.payload ?? {}),
    requestId: options.requestId ?? null,
    createdAt: new Date(),
    prevHash: last?.hash ?? null,
    keyId: auditKeyring().currentId,
  };
  await tx.insert(accountEvents).values({ ...fields, hash: accountHash(fields) });
  // In the same transaction: told if and only if it was recorded.
  if (MAILED_ACCOUNT_CHANGES.has(eventType)) {
    await queueAccountChangeMail(tx, changeMailOf(id, eventType, options, fields.createdAt));
  }
}

/** The same, in a transaction of its own, for callers outside one. */
export function recordAccountEventNow(
  db: Database,
  userId: string,
  eventType: AccountEventType,
  options: AccountEventOptions = {},
) {
  return db
    .transaction((tx) => recordAccountEvent(tx, userId, eventType, options))
    .catch(async (error: unknown) => {
      // The change it records has already happened; if the trail could not
      // take it (its lock timed out under a flood of failed sign-ins), the
      // owner is still told. The error still reaches the caller.
      if (MAILED_ACCOUNT_CHANGES.has(eventType)) {
        await queueAccountChangeMail(db, changeMailOf(userId, eventType, options, new Date()));
      }
      throw error;
    });
}

/** Writes scheduled for after a reply, so a caller can wait for them. */
const deferred = new Set<Promise<void>>();

/**
 * Record an event after the current reply has been sent.
 *
 * For an event whose timing must not show in the response (a failed
 * sign-in, which only an existing account can have). Errors go to
 * `onError`; nothing is thrown at the request that caused it.
 */
export function deferAccountEvent(
  db: Database,
  userId: string,
  eventType: AccountEventType,
  options: AccountEventOptions,
  onError: (error: unknown) => void,
) {
  const write = new Promise<void>((resolve) => {
    setImmediate(() => {
      recordAccountEventNow(db, userId, eventType, options).catch(onError).finally(resolve);
    });
  });
  deferred.add(write);
  write.finally(() => deferred.delete(write));
}

/** Wait for every deferred write still in flight: before tests reset, and at shutdown. */
export async function settleDeferredAccountEvents() {
  await Promise.all([...deferred]);
}

export type AccountEventRow = typeof accountEvents.$inferSelect;

/** One account's events, newest first, keyset-paged by seq. */
export async function listAccountEvents(
  db: Executor,
  userId: string,
  query: { before?: number; limit: number },
) {
  const rows = await db
    .select()
    .from(accountEvents)
    .where(
      and(
        eq(accountEvents.userId, userId),
        query.before !== undefined ? lt(accountEvents.seq, query.before) : undefined,
      ),
    )
    .orderBy(desc(accountEvents.seq))
    .limit(query.limit);
  const last = rows.at(-1);
  return { rows, nextCursor: rows.length === query.limit && last ? last.seq : null };
}

export type AccountChainReport = {
  ok: boolean;
  checked: number;
  broken: { seq: number; reason: 'missing' | 'altered' | 'relinked' | 'unverifiable' } | null;
};

function rowHolds(row: AccountEventRow): 'ok' | 'altered' | 'unknown-key' {
  if (!AUDIT_KEY_ID.test(row.keyId)) return 'altered';
  if (!auditKeyring().keys.has(row.keyId)) return 'unknown-key';
  try {
    const expected = Buffer.from(accountHash(row), 'utf8');
    const stored = Buffer.from(row.hash, 'utf8');
    return expected.length === stored.length && timingSafeEqual(expected, stored)
      ? 'ok'
      : 'altered';
  } catch {
    return 'altered';
  }
}

const VERIFY_BATCH = 500;

type Walk = { expectedSeq: number; prevHash: string | null; checked: number };

/** Check one row against the walk so far; a break, or null if it holds. */
function checkRow(row: AccountEventRow, walk: Walk): AccountChainReport['broken'] {
  if (row.seq !== walk.expectedSeq) return { seq: walk.expectedSeq, reason: 'missing' };
  const holds = rowHolds(row);
  if (holds !== 'ok') {
    return { seq: row.seq, reason: holds === 'unknown-key' ? 'unverifiable' : 'altered' };
  }
  if (row.prevHash !== walk.prevHash) return { seq: row.seq, reason: 'relinked' };
  return null;
}

/** Walk an account's chain from the first event and report the first break. */
export async function verifyAccountChain(
  db: Executor,
  userId: string,
): Promise<AccountChainReport> {
  const walk: Walk = { expectedSeq: 1, prevHash: null, checked: 0 };

  for (;;) {
    const rows = await db
      .select()
      .from(accountEvents)
      .where(and(eq(accountEvents.userId, userId), gt(accountEvents.seq, walk.expectedSeq - 1)))
      .orderBy(asc(accountEvents.seq))
      .limit(VERIFY_BATCH);

    for (const row of rows) {
      const broken = checkRow(row, walk);
      if (broken) return { ok: false, checked: walk.checked, broken };
      walk.checked++;
      walk.expectedSeq = row.seq + 1;
      walk.prevHash = row.hash;
    }
    if (rows.length < VERIFY_BATCH) break;
  }
  return { ok: true, checked: walk.checked, broken: null };
}
