import {
  ASSIST_JOB,
  AUTO_CLOSE_JOB,
  AUTO_CYCLES_JOB,
  AUTOMATION_JOB,
  AUTOMATION_SCHEDULE_JOB,
  auditKeyringFromEnv,
  configureAuditKeys,
  createDatabase,
  type EnqueueOptions,
  enqueue,
  hasPendingJob,
  listenForJobs,
  pruneBeats,
  REPEATS_JOB,
  SANDBOX_JOB,
  SAPHA_REPLY_JOB,
  SAPHA_RETENTION_JOB,
  SEAT_HANDOVERS_JOB,
  STORAGE_PURGE_JOB,
  STORY_EXPIRY_INTERVAL_MS,
  STORY_EXPIRY_JOB,
  scheduleRecurring,
  startBeats,
  TRASH_PURGE_JOB,
  UPDATE_DRAFTS_JOB,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { mailerFromEnv } from '@robis/mailer';
import {
  STALE_REVIEWS_JOB,
  TRIAGE_JOB,
  WEEKLY_REWORD_JOB,
  WEEKLY_UPDATE_JOB,
  WORKFLOW_TRIAGE_JOB,
} from '@robis/shared';
import { loadConfig, portFrom } from '@robis/shared/config';
import { startTracingFromEnv } from '@robis/telemetry';
import { log, setLogService } from '@robis/telemetry/log';
import { assistHandler } from './assist-job.ts';
import { auditStreamConfig, httpSink, streamAuditEvents } from './audit-stream.ts';
import { BOARD_SNAPSHOTS_INTERVAL_MS, BOARD_SNAPSHOTS_JOB } from './board-snapshots.ts';
import { CHARTER_CHANGES_INTERVAL_MS, CHARTER_CHANGES_JOB } from './charter-changes.ts';
import { chatPostHandlers } from './chat-post.ts';
import { CHECKIN_ROUNDS_JOB } from './checkin-rounds.ts';
import { CYCLE_ENDING_JOB } from './cycle-ending.ts';
import { DECISION_REVISIT_JOB } from './decision-revisit.ts';
import { DIRECT_RETENTION_JOB, directRetentionHandler } from './direct-retention.ts';
import { handlers } from './handlers.ts';
import { DEFAULT_HEARTBEAT_FILE, heartbeat } from './heartbeat.ts';
import { ISSUE_DUE_JOB } from './issue-due.ts';
import { ISSUE_TARGET_JOB } from './issue-target.ts';
import { mailHandlers } from './mail.ts';
import { MEETING_SOON_INTERVAL_MS, MEETING_SOON_JOB } from './meeting-soon.ts';
import { serveWorkerMetrics, workerMetrics } from './metrics.ts';
import { PAPERS_DUE_INTERVAL_MS, PAPERS_DUE_JOB } from './papers-due.ts';
import { PICTURES_INTERVAL_MS, PICTURES_JOB, picturesHandler } from './pictures/job.ts';
import { dailyBudget } from './provider-budget.ts';
import { checkVapidKeys, pushHandlers, pushOffHandlers, vapidFromEnv } from './push.ts';
import { RELEASE_DUE_JOB } from './release-due.ts';
import { RESOLUTION_CLOSING_INTERVAL_MS, RESOLUTION_CLOSING_JOB } from './resolution-closing.ts';
import { Runner } from './runner.ts';
import { saphaReplyHandler, saphaRetentionHandler } from './sapha-reply.ts';
import { SHOTS_INTERVAL_MS, SHOTS_JOB, shotsHandler } from './shots.ts';
import { SIGNUP_TOMORROW_INTERVAL_MS, SIGNUP_TOMORROW_JOB } from './signup-tomorrow.ts';
import { storagePurgeHandler, workerStorage } from './storage-purge.ts';
import {
  providerAgentModel,
  providerAssistant,
  providerRewriter,
  providerSummarizer,
} from './summary-provider.ts';
import { TOKEN_EXPIRY_JOB } from './token-expiry.ts';
import { SUMMARIES_PER_WORKSPACE_PER_DAY, triageHandler } from './triage.ts';
import { weeklyRewordHandler } from './workflows/reword.ts';
import { staleReviewsHandler } from './workflows/stale-reviews.ts';
import { workflowTriageHandler } from './workflows/triage.ts';

// Before anything else, and failing closed: see `loadConfig`. The origin is
// the one every mailed link is built from.
const {
  databaseUrl: DATABASE_URL,
  webOrigin,
  metricsHost,
} = loadConfig(process.env, { webOrigin: true });
// The audit keys, which also key the fingerprints of addresses mail is
// stopped to: read now, so a worker without them refuses to start rather
// than fail each mail it sends (production needs AUDIT_HMAC_KEYS here, as
// on the API).
configureAuditKeys(auditKeyringFromEnv(process.env));
// Spans to a collector when OTEL_EXPORTER_OTLP_ENDPOINT names one (A5).
const tracing = startTracingFromEnv('worker');
setLogService('worker');

const { db, close } = createDatabase(DATABASE_URL, { max: 5 });

/** How long the worker waits, idle, when nothing wakes it (stage 3, item 26). */
const FALLBACK_POLL_MS = 30_000;

// The queue, the audit stream's lag and each job's outcome, for Prometheus
// (A5); kinds are the handlers' names, a fixed list.
const metrics = workerMetrics(db, {
  knows: (kind) => Object.hasOwn(handlers, kind),
  auditStream: auditStreamConfig(process.env) !== null,
});

const runner = new Runner({
  db,
  handlers,
  idleDelayMs: FALLBACK_POLL_MS,
  onPoll: heartbeat(process.env.WORKER_HEARTBEAT_FILE ?? DEFAULT_HEARTBEAT_FILE),
  observe: metrics.observe,
  // Only the kinds it has handlers for. A job queued for newer code (an API
  // restarted before this worker) waits for the worker that knows it rather
  // than being dead-lettered here; one nothing handles shows as waiting on
  // Insights. Automation rules run in the API, which signs the trail (B9),
  // and so do exports (C6), which read tables this role is not given,
  // repeating issues, which the API files, automatic cycles and auto-close,
  // which move issues as the API does, emptying the Trash of what is past
  // its days, which the API does by hand too, seat handovers, which write
  // the trail, sandbox removal and the weekly
  // status drafts, with the weekly update workflow's, and the look that runs
  // scheduled automation rules: none of them is among
  // these handlers, and they stay named here as well.
  // Read at each claim: mail, push and the rest are added below.
  ownKinds: true,
  exceptKinds: [
    AUTO_CLOSE_JOB,
    AUTO_CYCLES_JOB,
    AUTOMATION_JOB,
    AUTOMATION_SCHEDULE_JOB,
    WORKSPACE_EXPORT_JOB,
    REPEATS_JOB,
    SANDBOX_JOB,
    SEAT_HANDOVERS_JOB,
    TRASH_PURGE_JOB,
    UPDATE_DRAFTS_JOB,
    WEEKLY_UPDATE_JOB,
  ],
});

/**
 * Recurring maintenance.
 *
 * Scheduled by re-enqueueing with a delay rather than by a cron process: one
 * fewer moving part, and the schedule lives with the code that needs it. The
 * cost is that a job lost to a dead-letter takes its schedule with it, which is
 * why `sessions.cleanup` is harmless to miss.
 */
const HOUR_MS = 60 * 60 * 1000;

/**
 * How often to look for people worth nudging. Frequent enough that a new
 * account gets a prompt the same session, rare enough that the weekly dedupe
 * bucket does the real rate limiting.
 */
const NUDGE_INTERVAL_MS = positiveMs(process.env.NUDGE_INTERVAL_MS, 15 * 60 * 1000);

/** A duration from the environment, checked now: NaN would schedule nothing. */
function positiveMs(raw: string | undefined, fallback: number): number {
  const value = raw?.trim() ? Number(raw) : fallback;
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`NUDGE_INTERVAL_MS must be a whole number of milliseconds; got "${raw}".`);
  }
  return value;
}

async function scheduleMaintenance() {
  // Once each, however often the worker restarts: see `scheduleRecurring`.
  const { dropped } = await scheduleRecurring(db, [
    { kind: 'sessions.cleanup', delayMs: HOUR_MS },
    { kind: 'nudges.scan', delayMs: NUDGE_INTERVAL_MS },
    { kind: 'agents.judge', delayMs: HOUR_MS },
    // Hourly, so the day's digests go out within the hour of DIGEST_HOUR_UTC (C3).
    { kind: 'digests.scan', delayMs: HOUR_MS },
    // Stories past their 24 hours (B2): hidden at once, deleted within this.
    { kind: STORY_EXPIRY_JOB, delayMs: STORY_EXPIRY_INTERVAL_MS },
    // Hourly, so a cycle's day-before notice goes out within the hour of nine there.
    { kind: CYCLE_ENDING_JOB, delayMs: HOUR_MS },
    // And a release's, the day before its day.
    { kind: RELEASE_DUE_JOB, delayMs: HOUR_MS },
    // And an issue's, to its assignee, the morning before it is due.
    { kind: ISSUE_DUE_JOB, delayMs: HOUR_MS },
    // And a decision's owner, on the morning of its revisit day.
    { kind: DECISION_REVISIT_JOB, delayMs: HOUR_MS },
    // And each team with check ins on, as a round opens; rounds past their end close.
    { kind: CHECKIN_ROUNDS_JOB, delayMs: HOUR_MS },
    // And a team whose charter's words changed, once they settle (D4).
    { kind: CHARTER_CHANGES_JOB, delayMs: CHARTER_CHANGES_INTERVAL_MS },
    // And an open issue's, to its assignee, once it passes its resolve target.
    { kind: ISSUE_TARGET_JOB, delayMs: HOUR_MS },
    // And everyone in a meeting, about ten minutes before it starts: each minute.
    { kind: MEETING_SOON_JOB, delayMs: MEETING_SOON_INTERVAL_MS },
    // And everyone with a place on a sign-up sheet's shift, the day before it.
    { kind: SIGNUP_TOMORROW_JOB, delayMs: SIGNUP_TOMORROW_INTERVAL_MS },
    // And each seat that has not answered, a day before a written resolution closes.
    { kind: RESOLUTION_CLOSING_JOB, delayMs: RESOLUTION_CLOSING_INTERVAL_MS },
    // And each presenter whose agenda item still waits, the day before its papers are due.
    { kind: PAPERS_DUE_JOB, delayMs: PAPERS_DUE_INTERVAL_MS },
    // And a personal token's owner, once, the week before it stops.
    { kind: TOKEN_EXPIRY_JOB, delayMs: HOUR_MS },
    // Conversations with Sapha past their 30 days.
    { kind: SAPHA_RETENTION_JOB, delayMs: HOUR_MS },
    // Direct messages past their workspace's retention period, if it set one.
    { kind: DIRECT_RETENTION_JOB, delayMs: HOUR_MS },
    // Rewind's snapshot of each board that changed, for the day before (R3).
    { kind: BOARD_SNAPSHOTS_JOB, delayMs: BOARD_SNAPSHOTS_INTERVAL_MS },
  ]);
  if (dropped > 0) log.info(`maintenance: dropped ${dropped} repeated waiting jobs`);
}

// Recurring jobs re-enqueue themselves after running, which keeps the schedule
// next to the work instead of in a separate cron process.
const reschedule = <T extends keyof typeof handlers>(
  kind: T,
  delayMs: number,
  options: EnqueueOptions = {},
) => {
  const original = handlers[kind]!;

  handlers[kind] = async (payload, context) => {
    await original(payload, context);
    await enqueue(context.db, kind, {}, { ...options, delayMs });
  };
};

/*
 * Account mail. The driver comes from the same variables the API checks,
 * and links are built from WEB_ORIGIN, never from anything a request sent.
 * In production with no SMTP configured this throws, and the worker refuses
 * to start rather than quietly print reset links into its log.
 */
Object.assign(handlers, mailHandlers({ mailer: mailerFromEnv(process.env), webOrigin }));

// Board news to Slack and Discord, with links to issues built from WEB_ORIGIN.
Object.assign(handlers, chatPostHandlers({ webOrigin }));

// Web push (C3), when keys are set. Without them nobody new can subscribe
// (the API offers no key); a push job for someone who subscribed while it
// was on is dropped rather than failed.
const vapid = vapidFromEnv(process.env);
if (vapid) {
  await checkVapidKeys(vapid.keys);
  Object.assign(handlers, pushHandlers(vapid));
} else {
  Object.assign(handlers, pushOffHandlers());
  log.warn('VAPID keys are not set: web push is off.');
}

// Files left behind by deleted issues, comments and workspaces.
handlers[STORAGE_PURGE_JOB] = storagePurgeHandler(workerStorage(process.env));

// The scripted triage agent (B5), through the MCP server. Without its
// address the jobs wait in the queue, and the log says why.
const mcpUrl = process.env.MCP_URL;
// The optional one-line summary: only with a key, and then only for
// workspaces that turned it on (they send issue text to a third party).
const summaryKey = process.env.SUMMARY_API_KEY;
const summarize = summaryKey
  ? providerSummarizer({ apiKey: summaryKey, model: process.env.SUMMARY_MODEL || undefined })
  : undefined;
// One day's bound on background calls per workspace, shared by triage
// summaries and the weekly update's rewording.
const providerBudget = dailyBudget(SUMMARIES_PER_WORKSPACE_PER_DAY);
// The weekly update reworded (agent workflows): only where an admin turned
// it on, and without a key the template text alone stays.
handlers[WEEKLY_REWORD_JOB] = weeklyRewordHandler({
  reword: summaryKey
    ? providerRewriter({ apiKey: summaryKey, model: process.env.SUMMARY_MODEL || undefined })
    : undefined,
  budget: providerBudget,
  perDay: SUMMARIES_PER_WORKSPACE_PER_DAY,
});
// Assistance (D3): asks the API queued, answered here, the one place that
// talks to the provider; without a key each ask fails at once.
handlers[ASSIST_JOB] = assistHandler(
  summaryKey
    ? providerAssistant({ apiKey: summaryKey, model: process.env.SUMMARY_MODEL || undefined })
    : undefined,
);
// Sapha, the agent: a turn of a conversation, answered here in a few steps;
// without a key each turn fails at once. Old conversations go hourly.
handlers[SAPHA_REPLY_JOB] = saphaReplyHandler(
  summaryKey
    ? providerAgentModel({ apiKey: summaryKey, model: process.env.SUMMARY_MODEL || undefined })
    : undefined,
);
handlers[SAPHA_RETENTION_JOB] = saphaRetentionHandler();
handlers[DIRECT_RETENTION_JOB] = directRetentionHandler();
if (mcpUrl) {
  handlers[TRIAGE_JOB] = triageHandler({ mcpUrl, summarize, budget: providerBudget });
  // Agent workflows: triage on boards with triage on, as the workflow's own member.
  handlers[WORKFLOW_TRIAGE_JOB] = workflowTriageHandler({ mcpUrl });
  // And the stale review chaser: looked for hourly, each workspace once a day.
  handlers[STALE_REVIEWS_JOB] = staleReviewsHandler({ mcpUrl });
  reschedule(STALE_REVIEWS_JOB, HOUR_MS);
  if (!(await hasPendingJob(db, STALE_REVIEWS_JOB))) {
    await enqueue(db, STALE_REVIEWS_JOB, {}, { delayMs: 60_000 });
  }
  // Different shots (Phase 2c): an idea a day from each workspace's chosen
  // agent. Looked for hourly, and once soon after a start, so a new day's
  // shot does not wait an hour for a restarted worker.
  handlers[SHOTS_JOB] = shotsHandler({ mcpUrl });
  reschedule(SHOTS_JOB, SHOTS_INTERVAL_MS);
  if (!(await hasPendingJob(db, SHOTS_JOB))) {
    await enqueue(db, SHOTS_JOB, {}, { delayMs: 30_000 });
  }
} else {
  log.warn(
    'MCP_URL is not set: new issues are not triaged by an agent or a workflow, and no shots are posted.',
  );
}

// The pictures agent (Phase 2c): a credited, openly licensed picture a day
// for each workspace that chose one, posted through the API. Without the
// API's address, or with no workspace choosing it, nothing is fetched.
const apiUrl = process.env.API_URL;
if (apiUrl) {
  handlers[PICTURES_JOB] = picturesHandler({
    apiUrl,
    userAgent: process.env.PICTURES_USER_AGENT || undefined,
  });
  reschedule(PICTURES_JOB, PICTURES_INTERVAL_MS);
  if (!(await hasPendingJob(db, PICTURES_JOB))) {
    await enqueue(db, PICTURES_JOB, {}, { delayMs: 60_000 });
  }
} else {
  log.warn('API_URL is not set: the pictures agent posts nothing.');
}

reschedule('sessions.cleanup', HOUR_MS);
reschedule('nudges.scan', NUDGE_INTERVAL_MS);
reschedule('agents.judge', HOUR_MS);
reschedule('digests.scan', HOUR_MS);
reschedule(STORY_EXPIRY_JOB, STORY_EXPIRY_INTERVAL_MS);
reschedule(CYCLE_ENDING_JOB, HOUR_MS);
reschedule(RELEASE_DUE_JOB, HOUR_MS);
reschedule(ISSUE_DUE_JOB, HOUR_MS);
reschedule(DECISION_REVISIT_JOB, HOUR_MS);
reschedule(CHECKIN_ROUNDS_JOB, HOUR_MS);
reschedule(CHARTER_CHANGES_JOB, CHARTER_CHANGES_INTERVAL_MS);
reschedule(ISSUE_TARGET_JOB, HOUR_MS);
reschedule(MEETING_SOON_JOB, MEETING_SOON_INTERVAL_MS);
reschedule(SIGNUP_TOMORROW_JOB, SIGNUP_TOMORROW_INTERVAL_MS);
reschedule(RESOLUTION_CLOSING_JOB, RESOLUTION_CLOSING_INTERVAL_MS);
reschedule(PAPERS_DUE_JOB, PAPERS_DUE_INTERVAL_MS);
reschedule(TOKEN_EXPIRY_JOB, HOUR_MS);
reschedule(SAPHA_RETENTION_JOB, HOUR_MS);
reschedule(DIRECT_RETENTION_JOB, HOUR_MS);
reschedule(BOARD_SNAPSHOTS_JOB, BOARD_SNAPSHOTS_INTERVAL_MS);

await scheduleMaintenance();

/*
 * The SIEM stream, when a receiver is configured.
 *
 * A failed delivery throws, and the queue retries it with backoff (capped at
 * an hour). The attempt budget is large on purpose: a receiver that is down
 * for an afternoon must delay the stream, not end it, because a stream job
 * that dead-letters takes its schedule with it.
 */
const STREAM_MAX_ATTEMPTS = 200;
const auditStream = auditStreamConfig(process.env);

if (auditStream) {
  const sink = httpSink(auditStream);

  handlers['audit.stream'] = async (_payload, context) => {
    const { delivered } = await streamAuditEvents(context.db, sink);
    if (delivered > 0) log.info(`audit stream: delivered ${delivered} events`);
  };
  reschedule('audit.stream', auditStream.intervalMs, { maxAttempts: STREAM_MAX_ATTEMPTS });

  // One chain, however many times the worker restarts.
  if (!(await hasPendingJob(db, 'audit.stream'))) {
    await enqueue(db, 'audit.stream', {}, { maxAttempts: STREAM_MAX_ATTEMPTS });
  }
  log.info(`Audit stream on, to ${auditStream.url.origin}`);
}

// Woken as each job is queued, rather than polling every second. Opened
// last, after every configuration check, so a misconfigured worker refuses
// with its reason rather than failing to reach the database first.
const jobsListener = await listenForJobs(DATABASE_URL, () => runner.wake());

// Not on any public port: inside the network, for Prometheus to scrape.
const metricsServer = serveWorkerMetrics(metrics, {
  port: portFrom(process.env, 'WORKER_METRICS_PORT', 9467),
  hostname: metricsHost,
});

// The status page's record: a beat a minute while the worker runs, and
// beats past 90 days cleared once an hour.
const stopBeats = startBeats(db, 'worker', (error) =>
  log.warn('worker: status beat not written', { err: error }),
);
const pruning = setInterval(() => {
  pruneBeats(db).catch((error: unknown) =>
    log.warn('worker: old status beats not cleared', { err: error }),
  );
}, HOUR_MS);

log.info(`Worker ${runner.id} waiting for jobs (woken on each, polling every 30 s)`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    // Stop claiming, let the in-flight batch finish, then release the pool.
    // Anything still claimed is reclaimed by another worker after the
    // visibility timeout.
    runner.stop();
    stopBeats();
    clearInterval(pruning);
    metricsServer.stop();
    await jobsListener.close();
    await close();
    await tracing.stop();
    process.exit(0);
  });
}

await runner.start();
