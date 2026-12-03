import { lt, sql } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { statusBeats } from './schema.ts';

/**
 * The public status page's record: each service writes one beat a minute
 * while it runs, so a minute without one is a minute it was down (or the
 * computer it runs on was asleep). Beats from two instances, or a minute
 * written twice, are the same row. Nothing about anyone is kept.
 */

export const STATUS_COMPONENTS = ['api', 'realtime', 'worker'] as const;
export type StatusComponent = (typeof STATUS_COMPONENTS)[number];

const MINUTE_MS = 60_000;
/** How long beats are kept: the page shows 90 days. */
export const STATUS_KEPT_DAYS = 91;

/** This minute's beat for `component`. */
export async function recordBeat(db: Executor, component: StatusComponent, at = Date.now()) {
  const minute = new Date(Math.floor(at / MINUTE_MS) * MINUTE_MS);
  await db.insert(statusBeats).values({ component, minute }).onConflictDoNothing();
}

/**
 * Beat now and every minute until stopped. A failed beat is logged and the
 * next one tried: the page shows the gap, which is the truth.
 */
export function startBeats(
  db: Executor,
  component: StatusComponent,
  onError: (error: unknown) => void,
  intervalMs = MINUTE_MS,
): () => void {
  const beat = () => recordBeat(db, component).catch(onError);
  void beat();
  const timer = setInterval(beat, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

/** Beats older than the page shows, removed. */
export async function pruneBeats(db: Executor, now = Date.now()): Promise<void> {
  const before = new Date(now - STATUS_KEPT_DAYS * 24 * 60 * MINUTE_MS);
  await db.delete(statusBeats).where(lt(statusBeats.minute, before));
}

export type BeatDay = { component: string; day: string; minutes: number };

/** Minutes with a beat, per component per UTC day, since `since`. */
export function beatDays(db: Executor, since: Date): Promise<BeatDay[]> {
  const day = sql<string>`to_char(${statusBeats.minute} at time zone 'UTC', 'YYYY-MM-DD')`;
  return db
    .select({ component: statusBeats.component, day, minutes: sql<number>`count(*)::int` })
    .from(statusBeats)
    .where(sql`${statusBeats.minute} >= ${since.toISOString()}::timestamptz`)
    .groupBy(statusBeats.component, sql`2`)
    .orderBy(sql`2`, statusBeats.component);
}

/** The first beat kept, when the record starts; null before any. */
export async function firstBeat(db: Executor): Promise<Date | null> {
  const [row] = await db
    .select({ at: sql<string | null>`min(${statusBeats.minute})` })
    .from(statusBeats);
  return row?.at ? new Date(row.at) : null;
}

/**
 * Each component's latest beat in the last day: an older one means down
 * either way, and the day is all the index needs to read.
 */
export async function latestBeats(db: Executor): Promise<{ component: string; at: Date }[]> {
  const rows = await db
    .select({ component: statusBeats.component, at: sql<string>`max(${statusBeats.minute})` })
    .from(statusBeats)
    .where(sql`${statusBeats.minute} >= now() - interval '1 day'`)
    .groupBy(statusBeats.component);
  return rows.map((row) => ({ component: row.component, at: new Date(row.at) }));
}
