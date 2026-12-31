import {
  AUTO_CLOSE_JOB,
  AUTO_CYCLES_JOB,
  AUTOMATION_SCHEDULE_JOB,
  auditKeyringFromEnv,
  configureAuditKeys,
  createDatabase,
  REPEATS_JOB,
  SANDBOX_JOB,
  SEAT_HANDOVERS_JOB,
  settleAgentSteps,
  settleDeferredAccountEvents,
  startBeats,
  TRASH_PURGE_JOB,
  UPDATE_DRAFTS_JOB,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { mailerFromEnv } from '@robis/mailer';
import { WEEKLY_UPDATE_JOB } from '@robis/shared';
import { storageFromEnv } from '@robis/storage';
import { startTracingFromEnv } from '@robis/telemetry';
import { setLogService } from '@robis/telemetry/log';
import {
  COURSE_LEFTOVERS_JOB,
  courseLeftoversHandler,
  scheduleCourseLeftovers,
} from './account/course-leftovers-sweep.ts';
import { buildApp, rateStoreFromEnv } from './app.ts';
import { startApiRunner, startAutomationRunner } from './automation/runner.ts';
import { scheduledRulesHandler, scheduleScheduledRules } from './automation/schedule.ts';
import { autoCyclesHandler, scheduleAutoCycles } from './cycles/auto.ts';
import { loadEnv } from './env.ts';
import { runExportJob } from './exports/job.ts';
import { autoCloseHandler, scheduleAutoClose } from './issues/auto-close.ts';
import { scheduleTrashPurge, trashPurgeHandler } from './issues/trash.ts';
import { serveMetrics } from './metrics.ts';
import { proofKeysFrom } from './proofs/signing.ts';
import { repeatsHandler, scheduleRepeats } from './repeats/run.ts';
import { sandboxHandler, scheduleSandboxRemoval } from './sandbox/run.ts';
import { scheduleSeatHandovers, seatHandoversHandler } from './seat-handovers/schedule.ts';
import { scheduleUpdateDrafts, updateDraftsHandler } from './update-drafts/weekly.ts';
import { scheduleWeeklyUpdates, weeklyUpdateHandler } from './update-drafts/workflow.ts';

const env = loadEnv();
// Spans to a collector when OTEL_EXPORTER_OTLP_ENDPOINT names one (A5).
const tracing = startTracingFromEnv('api');
setLogService('api');
const { db, close } = createDatabase(env.DATABASE_URL, { max: env.DB_POOL_MAX });
// The rate counts get a small pool of their own that gives up fast (A6): a
// flood of requests can fill the main pool, and the limits must still count
// (or fall back to memory) rather than queue behind it.
const rates = createDatabase(env.DATABASE_URL, { max: 4, statementTimeoutMs: 1000 });

/*
 * Mail is sent by the worker, but the API checks the same configuration and
 * refuses to start without a production driver. Accepting reset requests
 * that nothing will ever deliver, or that the console driver would print
 * into a log, is worse than not starting: the missing piece stays visible.
 */
mailerFromEnv({ ...process.env, NODE_ENV: env.NODE_ENV });

// The audit trail is signed with a key held outside the database; refuse to
// start in production without one. Chains from before signing are sealed
// once, by hand, with `bun run audit:seal` (see audit-seal.ts for why).
configureAuditKeys(auditKeyringFromEnv({ ...process.env, NODE_ENV: env.NODE_ENV }));

const app = buildApp({
  db,
  env,
  logger: env.API_LOG,
  rateLimits: { passwordForgotPerHourPerAddress: env.AUTH_FORGOT_PER_HOUR },
  rateStore: rateStoreFromEnv(env, rates.db),
});

await app.listen({ port: env.API_PORT, host: env.API_HOST });
const metricsServer = serveMetrics(app, { port: env.METRICS_PORT, hostname: env.METRICS_HOST });
// Automation rules run here, not in the worker: only the API signs the trail (B9).
const stopAutomation = startAutomationRunner(db, app.log);
// Exports run here too (C6), one at a time, against the routes' storage.
// A yearbook (X4) is signed with the proof key, as proof pages and minutes are.
const exportStorage = storageFromEnv(env);
const yearbookSigning = {
  keys: proofKeysFrom(env.PROOF_SIGNING_KEY, env.PROOF_RETIRED_KEYS),
  issuer: env.WEB_ORIGIN,
};
const stopExports = startApiRunner(
  db,
  app.log,
  'exports',
  {
    [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, exportStorage, payload, yearbookSigning),
  },
  1,
);

// The status page's record: a beat a minute while the API runs.
const stopBeats = startBeats(db, 'api', (error) =>
  app.log.warn({ err: error }, 'api: status beat not written'),
);

// Scheduled automation rules run here too, each once for each moment it is due.
await scheduleScheduledRules(db);
const stopScheduledRules = startApiRunner(db, app.log, 'scheduled-rules', {
  [AUTOMATION_SCHEDULE_JOB]: scheduledRulesHandler(db, app.log),
});

// Repeating issues are filed here too, as the API files every issue.
await scheduleRepeats(db);
const stopRepeats = startApiRunner(db, app.log, 'repeats', {
  [REPEATS_JOB]: repeatsHandler(db, app.log),
});

// Automatic cycles are made, and ended ones' work moved on, here too.
await scheduleAutoCycles(db);
const stopAutoCycles = startApiRunner(db, app.log, 'auto-cycles', {
  [AUTO_CYCLES_JOB]: autoCyclesHandler(db, app.log),
});

// Issues left untouched in To do are closed here, where a board asks for it.
await scheduleAutoClose(db);
const stopAutoClose = startApiRunner(db, app.log, 'auto-close', {
  [AUTO_CLOSE_JOB]: autoCloseHandler(db, app.log),
});

// Seat handovers are opened two weeks before a term ends, and completed, here too.
await scheduleSeatHandovers(db);
const stopSeatHandovers = startApiRunner(db, app.log, 'seat-handovers', {
  [SEAT_HANDOVERS_JOB]: seatHandoversHandler(db, app.log),
});

// Deleted issues past their 30 days in the Trash are removed here, files and all.
await scheduleTrashPurge(db);
const stopTrashPurge = startApiRunner(db, app.log, 'trash-purge', {
  [TRASH_PURGE_JOB]: trashPurgeHandler(db, app.log),
});

// Weekly status drafts are written here, on Monday mornings, never posted.
await scheduleUpdateDrafts(db);
const stopUpdateDrafts = startApiRunner(db, app.log, 'update-drafts', {
  [UPDATE_DRAFTS_JOB]: updateDraftsHandler(db, app.log),
});

// And the weekly update workflow's drafts, on Friday afternoons, for each board's approver.
await scheduleWeeklyUpdates(db);
const stopWeeklyUpdates = startApiRunner(db, app.log, 'weekly-update', {
  [WEEKLY_UPDATE_JOB]: weeklyUpdateHandler(db, app.log),
});

// What courses left behind: lapsed invitations, old rosters, teams nobody joined.
await scheduleCourseLeftovers(db);
const stopCourseLeftovers = startApiRunner(db, app.log, 'course-leftovers', {
  [COURSE_LEFTOVERS_JOB]: courseLeftoversHandler(db, app.log),
});

// Visitors' sandboxes past their day are removed here, with what they hold.
await scheduleSandboxRemoval(db);
const stopSandboxes = startApiRunner(db, app.log, 'sandboxes', {
  [SANDBOX_JOB]: sandboxHandler(db, app.log),
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    // Stop accepting connections and let in-flight requests finish before the
    // pool goes away, so a deploy doesn't turn into a burst of 500s.
    stopBeats();
    await app.close();
    metricsServer.stop();
    await stopAutomation();
    await stopExports();
    await stopScheduledRules();
    await stopRepeats();
    await stopAutoCycles();
    await stopAutoClose();
    await stopSeatHandovers();
    await stopTrashPurge();
    await stopUpdateDrafts();
    await stopWeeklyUpdates();
    await stopSandboxes();
    await stopCourseLeftovers();
    // A failed sign-in is recorded just after its reply; let those land.
    await settleDeferredAccountEvents();
    await settleAgentSteps();
    await Promise.all([close(), rates.close(), tracing.stop()]);
    process.exit(0);
  });
}
