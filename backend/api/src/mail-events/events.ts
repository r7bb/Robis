import { createHash, timingSafeEqual } from 'node:crypto';
import { type MailStopReason, mailStopReasonOf } from '@robis/shared';
import { z } from 'zod';

/**
 * What the mail provider's transactional webhook posts (Brevo's shape):
 * one event as a JSON object, or a batch of them as an array. Only three
 * fields are read: `event`, `email`, and when it happened (`ts_event`,
 * else `ts`, seconds since 1970); everything else is dropped unread.
 */

/** Events one request may carry. */
export const MAIL_EVENTS_MAX = 500;
/** The body's bound: a full batch of Brevo's events is well under it. */
export const MAIL_EVENTS_MAX_BYTES = 1024 * 1024;
/** As long as the longest address SMTP carries, with room. */
const ADDRESS_MAX = 320;

/** Seconds since 1970, as a number or as digits. */
const seconds = z.union([
  z.number(),
  z
    .string()
    .regex(/^\d{1,12}$/)
    .transform(Number),
]);

const eventSchema = z.object({
  event: z.string().trim().min(1).max(64),
  email: z
    .string()
    .trim()
    .min(3)
    .max(ADDRESS_MAX)
    .refine((address) => address.includes('@') && !/\s/.test(address)),
  // A time that cannot be read is no reason to drop the event: it is now.
  ts_event: seconds.optional().catch(undefined),
  ts: seconds.optional().catch(undefined),
});

export type MailEvent = {
  /** Why mail to the address stops; null for an event that stops nothing. */
  reason: MailStopReason | null;
  email: string;
  at: Date;
};

export type ParsedMailEvents = { events: MailEvent[]; unreadable: number };

/** Before this, a time is wrong rather than old. */
const EARLIEST_MS = Date.UTC(2020, 0, 1);
/** A provider's clock a little ahead is fine; a day ahead is not believed. */
const AHEAD_MS = 24 * 60 * 60 * 1000;

/** When an event happened: the provider's time if it is believable, otherwise now. */
export function eventTime(
  stamp: { ts_event?: number; ts?: number },
  now: Date = new Date(),
): Date {
  const raw = stamp.ts_event ?? stamp.ts;
  if (raw === undefined) return now;
  const ms = raw * 1000;
  if (!Number.isFinite(ms) || ms < EARLIEST_MS || ms > now.getTime() + AHEAD_MS) return now;
  return new Date(ms);
}

/**
 * The events in a parsed body, or null when it is neither an object nor an
 * array, or holds more than `MAIL_EVENTS_MAX`. One unreadable item in a
 * batch is counted and skipped, not a reason to refuse the rest: the
 * provider would only send the whole batch again.
 */
export function parseMailEvents(body: unknown, now: Date = new Date()): ParsedMailEvents | null {
  if (body === null || typeof body !== 'object') return null;
  const items: unknown[] = Array.isArray(body) ? body : [body];
  if (items.length > MAIL_EVENTS_MAX) return null;
  const events: MailEvent[] = [];
  let unreadable = 0;
  for (const item of items) {
    const parsed = eventSchema.safeParse(item);
    if (!parsed.success) {
      unreadable += 1;
      continue;
    }
    const { event, email, ...stamp } = parsed.data;
    events.push({ reason: mailStopReasonOf(event), email, at: eventTime(stamp, now) });
  }
  return { events, unreadable };
}

const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest();

/**
 * Whether an `Authorization` header carries `Bearer <expected>`, compared
 * in constant time: both sides are hashed first, so neither the token's
 * length nor where a guess first goes wrong shows in the time taken.
 */
export function bearerTokenMatches(header: string | undefined, expected: string): boolean {
  if (!expected || typeof header !== 'string') return false;
  const match = /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(header);
  const given = match?.[1] ?? '';
  // Hashed whatever was sent, so a missing token takes as long as a wrong one.
  const same = timingSafeEqual(digest(given), digest(expected));
  return same && given.length > 0;
}
