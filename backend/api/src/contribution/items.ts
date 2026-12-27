import { and, gte, lt, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

/**
 * What every source of the contribution record shares: who and when is
 * asked about, and the shape of one event behind a count.
 */

/** One record asked for: whose, by whom, and over which instants. */
export type Asked = {
  workspaceId: string;
  /** Whose record it is. */
  subjectId: string;
  /** Who is reading it, for what they may see (someone's draft is theirs). */
  viewerId: string;
  /** The first day and the last, on the clock of `timeZone`, as asked. */
  from: string;
  to: string;
  /** The IANA zone the days are counted in. */
  timeZone: string;
  /** From the first day's midnight up to, not including, the midnight after the last. */
  start: Date;
  end: Date;
};

export type Ref =
  | { type: 'issue'; id: string; key: string; title: string }
  | { type: 'document'; id: string; title: string }
  | { type: 'meeting'; id: string; title: string }
  | { type: 'thread'; id: string; spaceId: string; title: string }
  | { type: 'ask'; channelId: string; messageId: string }
  | { type: 'decision'; id: string; title: string | null };

/** One event behind a count. */
export type Item = {
  at: Date;
  kind: string | null;
  ref: Ref;
  written: { inserted: number; removed: number } | null;
  minutes: number | null;
};

/** An event with nothing but when it was and what it is about. */
export function itemOf(at: Date, ref: Ref, kind: string | null = null): Item {
  return { at, kind, ref, written: null, minutes: null };
}

/** A timestamp column in the period asked about. */
export function within(column: PgColumn, asked: Asked): SQL {
  return and(gte(column, asked.start), lt(column, asked.end))!;
}

/**
 * An audit event's payload as an object, or an empty one if it no longer
 * reads: a row changed behind the application's back costs that event,
 * not the record (and the chain check names it).
 */
export function payloadOf(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** A string field of a payload, or null. */
export function textField(payload: Record<string, unknown>, name: string): string | null {
  const value = payload[name];
  return typeof value === 'string' ? value : null;
}

/** The first of each key, in order: for "once per issue", newest first. */
export function firstOfEach<T>(rows: readonly T[], keyOf: (row: T) => string): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = keyOf(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
