import { currentTraceparent } from '@robis/telemetry';
import { and, eq, lt, lte, or, sql } from 'drizzle-orm';
import postgres from 'postgres';
import type { Database, Executor } from './index.ts';
import { jobs } from './schema.ts';

/**
 * Job queue on Postgres.
 *
 * See the note on the `jobs` table for why this is not Redis. The short
 * version: enqueueing can join the transaction that caused it, so a job is
 * never orphaned by a rollback and never lost by a crash between commit and
 * publish.
 */

/**
 * How long a claimed job may be held before another worker may take it.
 *
 * This is the cost of at-least-once delivery: a worker that hangs past this
 * window has its job reclaimed and run again, so handlers must be idempotent.
 * Too short and slow jobs get duplicated; too long and a crashed worker stalls
 * its jobs for that whole window.
 */
export const VISIBILITY_TIMEOUT_MS = 60_000;

/** Exponential backoff, capped so a permanently broken job still retries daily. */
export function backoffMs(attempts: number): number {
  return Math.min(2 ** attempts * 1000, 60 * 60 * 1000);
}

export type EnqueueOptions = {
  /** Delay before the job first becomes eligible. */
  delayMs?: number;
  maxAttempts?: number;
};

/**
 * Schedule a job.
 *
 * Takes an `Executor`, so callers can pass a transaction and have the job
 * commit atomically with whatever caused it.
 */
export async function enqueue(
  db: Executor,
  kind: string,
  payload: unknown,
  options: EnqueueOptions = {},
): Promise<string> {
  const runAt = new Date(Date.now() + (options.delayMs ?? 0));

  const [job] = await db
    .insert(jobs)
    .values({
      kind,
      payload: JSON.stringify(payload ?? {}),
      runAt,
      maxAttempts: options.maxAttempts ?? 5,
      traceParent: currentTraceparent(),
    })
    .returning({ id: jobs.id });

  // A delayed job is not due yet; the worker's fallback poll finds it.
  if (!options.delayMs) await wakeWorkers(db, kind);

  return job!.id;
}

/** The channel workers are woken on; the payload is the job's kind. */
export const JOBS_CHANNEL = 'robis_jobs';

/**
 * Wake an idle worker for a job queued for now (stage 3, item 26). Every
 * insert into the jobs table calls this. NOTIFY is transactional: in a
 * transaction it is delivered at commit, when the job can be seen, and not
 * at all if it rolls back.
 */
export async function wakeWorkers(db: Executor, kind: string): Promise<void> {
  await db.execute(sql`select pg_notify(${JOBS_CHANNEL}, ${kind})`);
}

/**
 * Call `onJob` whenever a job is queued for now, on a connection of its own:
 * LISTEN holds it for as long as it listens. For the worker, to wake from
 * its fallback sleep.
 */
export async function listenForJobs(
  url: string,
  onJob: (kind: string) => void,
): Promise<{ close: () => Promise<void> }> {
  const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  const subscription = await client.listen(JOBS_CHANNEL, (kind) => onJob(kind));
  return {
    async close() {
      await subscription.unlisten().catch(() => {});
      await client.end({ timeout: 5 });
    },
  };
}

export type ClaimedJob = {
  id: string;
  kind: string;
  payload: unknown;
  attempts: number;
  maxAttempts: number;
  /** The trace that queued it, to continue (A5); null when none was active. */
  traceParent: string | null;
};

/**
 * Atomically claim up to `limit` due jobs.
 *
 * `FOR UPDATE SKIP LOCKED` is what makes this work with many workers: each
 * transaction locks the rows it selects and *skips* rows already locked by
 * another, so workers take disjoint batches without blocking, and without a
 * coordinator deciding who gets what.
 *
 * The subquery matters. Locking has to happen against the ordered candidate
 * set before the update, otherwise concurrent workers can deadlock by taking
 * the same rows in different orders.
 *
 * Returned oldest-due first. That ordering is applied in JavaScript, because
 * `UPDATE ... RETURNING` makes no promise about row order regardless of what
 * the subquery sorted by.
 */
export async function claimJobs(
  db: Database,
  workerId: string,
  limit = 5,
  now: Date = new Date(),
  /** Only these kinds, when given. Lets a test deliver mail without running every job. */
  kinds?: readonly string[],
  /** Never these kinds: another process runs them (B9's rules run in the API). */
  exceptKinds?: readonly string[],
): Promise<ClaimedJob[]> {
  // Asked for no kinds: nothing to claim, and `in ()` is not valid SQL.
  if (kinds?.length === 0) return [];

  const staleBefore = new Date(now.getTime() - VISIBILITY_TIMEOUT_MS);

  /*
   * Timestamps are interpolated as ISO strings with an explicit cast. Inside a
   * raw `sql` template there is no column to infer a type from, so the driver
   * would otherwise try to serialise the Date as text and fail at bind time.
   */
  const dueBy = now.toISOString();
  const staleCutoff = staleBefore.toISOString();

  const rows = await db
    .update(jobs)
    .set({ lockedAt: now, lockedBy: workerId, attempts: sql`${jobs.attempts} + 1` })
    .where(
      sql`${jobs.id} in (
        select ${jobs.id} from ${jobs}
        where ${jobs.status} = 'pending'
          and ${jobs.runAt} <= ${dueBy}::timestamptz
          and (${jobs.lockedAt} is null or ${jobs.lockedAt} < ${staleCutoff}::timestamptz)
          ${kinds ? sql`and ${jobs.kind} in ${kinds}` : sql``}
          ${exceptKinds?.length ? sql`and ${jobs.kind} not in ${exceptKinds}` : sql``}
        order by ${jobs.runAt}
        for update skip locked
        limit ${limit}
      )`,
    )
    .returning({
      id: jobs.id,
      kind: jobs.kind,
      payload: jobs.payload,
      attempts: jobs.attempts,
      maxAttempts: jobs.maxAttempts,
      traceParent: jobs.traceParent,
      runAt: jobs.runAt,
    });

  /*
   * The `order by` in the subquery decides *which* rows are claimed, not the
   * order `RETURNING` emits them in -- Postgres leaves that unspecified. Sort
   * here so the runner genuinely processes a batch oldest-first rather than
   * relying on an ordering the database never promised.
   */
  return rows
    .sort((a, b) => a.runAt.getTime() - b.runAt.getTime())
    .map(({ runAt: _runAt, ...row }) => ({ ...row, payload: JSON.parse(row.payload) }));
}

/**
 * Mark a job done.
 *
 * Successful jobs are deleted rather than kept. The queue table is hot and
 * should stay small; `audit_events` already records what actually happened,
 * and a completed-job archive nobody reads is just vacuum pressure.
 */
export async function completeJob(db: Executor, jobId: string): Promise<void> {
  await db.delete(jobs).where(eq(jobs.id, jobId));
}

/**
 * Record a failure: reschedule with backoff, or dead-letter once the attempt
 * budget is spent.
 *
 * Failed jobs are kept, unlike successful ones -- they are the ones worth
 * looking at.
 */
export async function failJob(
  db: Executor,
  job: ClaimedJob,
  error: unknown,
  now: Date = new Date(),
): Promise<'retrying' | 'dead'> {
  const message = error instanceof Error ? error.message : String(error);
  const exhausted = job.attempts >= job.maxAttempts;

  await db
    .update(jobs)
    .set({
      status: exhausted ? 'failed' : 'pending',
      lastError: message.slice(0, 2000),
      lockedAt: null,
      lockedBy: null,
      runAt: exhausted ? undefined : new Date(now.getTime() + backoffMs(job.attempts)),
    })
    .where(eq(jobs.id, job.id));

  return exhausted ? 'dead' : 'retrying';
}

/** Jobs that are due and unclaimed. Used by tests and health reporting. */
export async function pendingCount(db: Executor, now: Date = new Date()): Promise<number> {
  const staleBefore = new Date(now.getTime() - VISIBILITY_TIMEOUT_MS);

  const rows = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.status, 'pending'),
        lte(jobs.runAt, now),
        or(sql`${jobs.lockedAt} is null`, lt(jobs.lockedAt, staleBefore)),
      ),
    );

  return rows.length;
}

/**
 * Whether a job of this kind is waiting or running.
 *
 * For recurring jobs that start themselves at boot: without this check every
 * restart adds another self-rescheduling chain beside the ones already
 * running. A claimed job stays `pending` until it completes, so a job in
 * flight counts too.
 */
export async function hasPendingJob(db: Executor, kind: string): Promise<boolean> {
  const [row] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.kind, kind), eq(jobs.status, 'pending')))
    .limit(1);

  return row !== undefined;
}

/**
 * Start each recurring job only if none of its kind is waiting, after
 * dropping any extra copies already waiting (not one running), the soonest
 * kept. Before this check was made at start-up, every restart began another
 * self-rescheduling chain, and the copies came due together, holding up the
 * mail queued behind them.
 */
export async function scheduleRecurring(
  db: Executor,
  schedule: readonly { kind: string; delayMs: number }[],
): Promise<{ started: string[]; dropped: number }> {
  if (schedule.length === 0) return { started: [], dropped: 0 };
  const kinds = sql.join(
    schedule.map(({ kind }) => sql`${kind}`),
    sql`, `,
  );
  const extra = await db.execute(sql`
    with waiting as (
      select id, row_number() over (partition by kind order by run_at, id) as place
        from ${jobs}
       where kind in (${kinds}) and status = 'pending' and locked_at is null
    )
    delete from ${jobs} where id in (select id from waiting where place > 1)
    returning id
  `);
  const started: string[] = [];
  for (const { kind, delayMs } of schedule) {
    if (await hasPendingJob(db, kind)) continue;
    await enqueue(db, kind, {}, { delayMs });
    started.push(kind);
  }
  return { started, dropped: [...extra].length };
}

export async function deadLetterCount(db: Executor): Promise<number> {
  const rows = await db.select({ id: jobs.id }).from(jobs).where(eq(jobs.status, 'failed'));
  return rows.length;
}

/**
 * The queue at a glance, for the worker's metrics (A5): jobs due and not
 * yet taken, how long the oldest of them has waited, and the dead letters.
 * One pass over the table; the pending part is what the partial index holds.
 */
export async function queueStats(
  db: Executor,
): Promise<{ due: number; oldestDueSeconds: number; dead: number }> {
  const staleBefore = new Date(Date.now() - VISIBILITY_TIMEOUT_MS).toISOString();
  const waiting = sql`${jobs.status} = 'pending' and ${jobs.runAt} <= now()
    and (${jobs.lockedAt} is null or ${jobs.lockedAt} < ${staleBefore}::timestamptz)`;
  const [row] = await db
    .select({
      due: sql<number>`(count(*) filter (where ${waiting}))::int`,
      oldest: sql<
        number | null
      >`extract(epoch from now() - min(${jobs.runAt}) filter (where ${waiting}))::float8`,
      dead: sql<number>`(count(*) filter (where ${jobs.status} = 'failed'))::int`,
    })
    .from(jobs);
  return {
    due: Number(row?.due ?? 0),
    oldestDueSeconds: Math.max(0, Number(row?.oldest ?? 0)),
    dead: Number(row?.dead ?? 0),
  };
}

/**
 * Repeating issues (Repeats): the job that files those due. It runs in the
 * API, which files issues and signs the trail, never in the worker.
 */
export const REPEATS_JOB = 'repeats.run';

/**
 * Automatic cycles: the look that makes each board's missing cycles and
 * moves an ended one's unfinished issues on. It runs in the API, which moves
 * issues and signs the trail, never in the worker.
 */
export const AUTO_CYCLES_JOB = 'cycles.auto';

/**
 * Auto-close: the hourly look that cancels each board's issues left
 * untouched in To do for as long as the board chose. It runs in the API,
 * which moves issues and signs the trail, never in the worker.
 */
export const AUTO_CLOSE_JOB = 'issues.auto_close';

/**
 * Seat handovers (O3): the hourly look that opens a handover for each term
 * two weeks from its end, names the incoming term once the seat has one,
 * and completes each on the incoming term's first day. It runs in the API,
 * which writes the trail, never in the worker.
 */
export const SEAT_HANDOVERS_JOB = 'seats.handovers';

/**
 * The Trash: the hourly look that removes deleted issues past their days
 * in the Trash, files and all. It runs in the API, beside the routes that
 * empty the Trash by hand, never in the worker.
 */
export const TRASH_PURGE_JOB = 'issues.trash_purge';

/**
 * Weekly status drafts: the Monday look that writes each busy board's week
 * out as a draft to approve. It runs in the API, which writes the drafts and
 * signs the trail, never in the worker.
 */
export const UPDATE_DRAFTS_JOB = 'update-drafts.weekly';
