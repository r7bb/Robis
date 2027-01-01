import {
  deleteExpiredAuthTokens,
  deleteExpiredChallenges,
  deleteExpiredPasskeyChallenges,
  deleteExpiredSessions,
  deleteExpiredSignInFlows,
  deleteStaleDevices,
  forgetStaleEmailChanges,
} from '@robis/auth';
import {
  type Database,
  deleteExpiredUsernameHolds,
  deleteStaleSignups,
  expireProposals,
  expireStories,
  judgeAgentChanges,
  pruneAgentHistory,
  pruneAutomationRuns,
  pruneEmailRecords,
  pruneExpiredAgentTokens,
  pruneExpiredChatLinks,
  pruneIdempotencyLedger,
  pruneProviderCalls,
  pruneReadings,
  pruneReadNotifications,
  pruneReviewChases,
  pruneUsageCounts,
  pruneWeeklySummaries,
  SCHEDULED_MESSAGE_JOB,
  type ScheduledMessageJob,
  STORY_EXPIRY_JOB,
  scanDigests,
  scanWeeklySummaries,
  sendScheduledMessage,
} from '@robis/database';
import {
  BOARD_SNAPSHOT_REBUILD_JOB,
  BOARD_SNAPSHOTS_JOB,
  runBoardSnapshotRebuild,
  runBoardSnapshots,
} from './board-snapshots.ts';
import { CHARTER_CHANGES_JOB, runCharterChangesScan } from './charter-changes.ts';
import { CHECKIN_ROUNDS_JOB, runCheckinRounds } from './checkin-rounds.ts';
import { CYCLE_ENDING_JOB, runCycleEndingScan } from './cycle-ending.ts';
import { DECISION_REVISIT_JOB, runDecisionRevisitScan } from './decision-revisit.ts';
import { ISSUE_DUE_JOB, runIssueDueScan } from './issue-due.ts';
import { ISSUE_TARGET_JOB, runIssueTargetScan } from './issue-target.ts';
import { MEETING_SOON_JOB, runMeetingSoonScan } from './meeting-soon.ts';
import { notifyHandlers } from './notify.ts';
import { scanNudges } from './nudges.ts';
import { PAPERS_DUE_JOB, runPapersDueScan } from './papers-due.ts';
import { RELEASE_DUE_JOB, runReleaseDueScan } from './release-due.ts';
import { RESOLUTION_CLOSING_JOB, runResolutionClosingScan } from './resolution-closing.ts';
import type { Handlers } from './runner.ts';
import { runSignupTomorrowScan, SIGNUP_TOMORROW_JOB } from './signup-tomorrow.ts';
import { runTokenExpiryScan, TOKEN_EXPIRY_JOB } from './token-expiry.ts';
import { webhookHandlers } from './webhook.ts';
import { workspaceWebhookHandlers } from './workspace-webhook.ts';

/**
 * Job handlers.
 *
 * Every one of these must be idempotent. The queue is at-least-once: a worker
 * that stalls past the visibility timeout has its job reclaimed and run again,
 * and there is no way to make delivery exactly-once without the handler's
 * cooperation.
 */

/** Delete session rows that have already expired. */
export const cleanupSessions = async (_payload: unknown, { db }: { db: Database }) => {
  await deleteExpiredSessions(db);
  // Reset and verification tokens expire the same way sessions do, and there
  // is no reason to run a second timer for the same kind of housekeeping.
  await deleteExpiredAuthTokens(db);
  // And sign-ins left at the second step (C4).
  await deleteExpiredChallenges(db);
  // And browsers not seen for longer than their cookie lives (C4).
  await deleteStaleDevices(db);
  // And passkey challenges nobody answered (C4).
  await deleteExpiredPasskeyChallenges(db);
  // And sign-ins with another provider nobody finished, which may name an address.
  await deleteExpiredSignInFlows(db);
  // So do username holds, once their 90 days are up.
  await deleteExpiredUsernameHolds(db);
  // And sign-ups nobody finished, which would otherwise name an address forever.
  await deleteStaleSignups(db);
  // And changes of address nobody confirmed, and old addresses past their week.
  await forgetStaleEmailChanges(db);
  // Idempotency keys past their 30-day replay window, and notifications read
  // more than 90 days ago (stage 3, item 30).
  await pruneIdempotencyLedger(db);
  await pruneReadNotifications(db);
  // Unsubscribe links past their 60 days, and digests long sent (C3).
  await pruneEmailRecords(db);
  await pruneWeeklySummaries(db);
  // And the triage agent's run tokens, a day after they expired (B5).
  await pruneExpiredAgentTokens(db);
  // Agents' runs and judged changes after 90 days, hint feedback after a year (B6).
  await pruneAgentHistory(db);
  // And system health's timings after a week (Phase 6).
  await pruneReadings(db);
  // And what the stale review chaser did, after thirty days (agent workflows).
  await pruneReviewChases(db);
  // And automation rules' runs, after ninety days.
  await pruneAutomationRuns(db);
  // And workflows' count of language-model calls, after ninety days.
  await pruneProviderCalls(db);
  // And links to Slack or Discord nobody confirmed, with the name kept beside each.
  await pruneExpiredChatLinks(db);
  // And usage counts (X5) older than thirteen months.
  await pruneUsageCounts(db);
};

/** Judge agents' changes that are seven days old: kept, edited or reverted (B6). */
export const judgeAgentWork = async (_payload: unknown, { db }: { db: Database }) => {
  await judgeAgentChanges(db);
  // Proposals nobody answered in seven days lapse (agent workflows).
  await expireProposals(db);
};

/** Periodic scan that decides who could use a prompt. See `nudges.ts`. */
export const runNudgeScan = async (_payload: unknown, { db }: { db: Database }) => {
  await scanNudges(db);
};

/**
 * Queue the day's digests for whoever has news waiting (C3), and on Mondays
 * the weekly summaries asked for. Runs hourly.
 */
export const runDigestScan = async (_payload: unknown, { db }: { db: Database }) => {
  await scanDigests(db);
  await scanWeeklySummaries(db);
};

/** Tell people with work open in a cycle that ends tomorrow. Runs hourly. */
export const runCycleEnding = async (_payload: unknown, { db }: { db: Database }) => {
  await runCycleEndingScan(db);
};

/** Tell people with work open in a release due tomorrow. Runs hourly. */
export const runReleaseDue = async (_payload: unknown, { db }: { db: Database }) => {
  await runReleaseDueScan(db);
};

/** Tell each assignee the morning before an issue of theirs is due. */
export const runIssueDue = async (_payload: unknown, { db }: { db: Database }) => {
  await runIssueDueScan(db);
};

export const runDecisionRevisit = async (_payload: unknown, { db }: { db: Database }) => {
  await runDecisionRevisitScan(db);
};

/** Open and close team check in rounds on each workspace's schedule. Runs hourly. */
export const runCheckinRoundsJob = async (_payload: unknown, { db }: { db: Database }) => {
  await runCheckinRounds(db);
};

/** Tell each assignee when an open issue of theirs passes its resolve target. Runs hourly. */
export const runIssueTarget = async (_payload: unknown, { db }: { db: Database }) => {
  await runIssueTargetScan(db);
};

/** Ask a team again once its charter's words change and settle (D4). Runs every two minutes. */
export const runCharterChanges = async (_payload: unknown, { db }: { db: Database }) => {
  await runCharterChangesScan(db);
};

/** Tell everyone in a meeting, about ten minutes before it starts. Runs each minute. */
export const runMeetingSoon = async (_payload: unknown, { db }: { db: Database }) => {
  await runMeetingSoonScan(db);
};

/** Remind each volunteer with a place, the day before their shift. Runs every 15 minutes. */
export const runSignupTomorrow = async (_payload: unknown, { db }: { db: Database }) => {
  await runSignupTomorrowScan(db);
};

/** Remind each seat that has not answered, a day before a written resolution closes. Runs every 15 minutes. */
export const runResolutionClosing = async (_payload: unknown, { db }: { db: Database }) => {
  await runResolutionClosingScan(db);
};

/** Remind each presenter whose item still waits, the day before the papers are due. Runs every 15 minutes. */
export const runPapersDue = async (_payload: unknown, { db }: { db: Database }) => {
  await runPapersDueScan(db);
};

/** Tell each owner, once, of a personal token of theirs that stops within the week. */
export const runTokenExpiry = async (_payload: unknown, { db }: { db: Database }) => {
  await runTokenExpiryScan(db);
};

/** Delete stories past their 24 hours, and queue their files (B2). */
export const runStoryExpiry = async (_payload: unknown, { db }: { db: Database }) => {
  await expireStories(db);
};

/** Post a chat message at the moment its author chose (it may be gone, or moved). */
export const runScheduledMessage = async (payload: unknown, { db }: { db: Database }) => {
  const { id } = payload as ScheduledMessageJob;
  if (typeof id === 'string') await sendScheduledMessage(db, id);
};

export const handlers: Handlers = {
  // Mentions, comments on your issue, assignments, meeting changes (C3).
  ...notifyHandlers,
  // A rule's outgoing webhook (B9); the rules themselves run in the API.
  ...webhookHandlers,
  ...workspaceWebhookHandlers,
  'sessions.cleanup': cleanupSessions,
  'nudges.scan': runNudgeScan,
  'agents.judge': judgeAgentWork,
  'digests.scan': runDigestScan,
  [STORY_EXPIRY_JOB]: runStoryExpiry,
  [SCHEDULED_MESSAGE_JOB]: runScheduledMessage,
  [CYCLE_ENDING_JOB]: runCycleEnding,
  [RELEASE_DUE_JOB]: runReleaseDue,
  [ISSUE_DUE_JOB]: runIssueDue,
  [DECISION_REVISIT_JOB]: runDecisionRevisit,
  [CHECKIN_ROUNDS_JOB]: runCheckinRoundsJob,
  [CHARTER_CHANGES_JOB]: runCharterChanges,
  [ISSUE_TARGET_JOB]: runIssueTarget,
  [MEETING_SOON_JOB]: runMeetingSoon,
  [SIGNUP_TOMORROW_JOB]: runSignupTomorrow,
  [RESOLUTION_CLOSING_JOB]: runResolutionClosing,
  [PAPERS_DUE_JOB]: runPapersDue,
  [TOKEN_EXPIRY_JOB]: runTokenExpiry,
  // Rewind's daily board snapshots (R3), and one board's rebuilt on demand.
  [BOARD_SNAPSHOTS_JOB]: runBoardSnapshots,
  [BOARD_SNAPSHOT_REBUILD_JOB]: runBoardSnapshotRebuild,
};
