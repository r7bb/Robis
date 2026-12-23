import {
  type Database,
  projects,
  projectUpdateDrafts,
  workflowProviderCalls,
  workflows,
  workspaces,
} from '@robis/database';
import { PROJECT_UPDATE_MAX_LENGTH, type WeeklyRewordJob } from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import type { ProviderBudget } from '../provider-budget.ts';
import type { JobHandler } from '../runner.ts';

/**
 * The weekly update reworded (agent workflows, slice 6). After the
 * workflow drafts a board's week, and only where an admin turned
 * rewording on, the worker sends the template text to the operator's
 * language model and keeps what comes back beside it, marked as generated.
 * The approver reads both and chooses; nothing is posted by this.
 *
 * Every call spends from the same daily bound as triage summaries and is
 * counted for the month on the workflow's card. Without a provider, over
 * the bound, or when the answer drops or invents an issue key, the
 * template text alone stays.
 */

export type Rewriter = (draft: { board: string; body: string }) => Promise<string | null>;

/** Issue keys as the template writes them (`WEB-12`). */
const ISSUE_KEY = /\b[A-Z][A-Z0-9]{0,9}-\d{1,9}\b/g;

const keysOf = (text: string) => new Set(text.match(ISSUE_KEY) ?? []);

/** What a crafted issue title might talk a model into adding: a link, an address, a mention. */
const REACHING_OUT = /https?:\/\/|www\.|\]\(|@/i;

/**
 * The model's answer as kept, or null: entities it echoed undone, and the
 * same issue keys as the template, no more and no fewer, so a reworded week
 * cannot name work it never had. Cut to what an update may hold.
 */
export function keptRewording(template: string, answer: string | null): string | null {
  if (!answer) return null;
  const text = answer.replace(/&lt;/g, '<').replace(/&amp;/g, '&').trim();
  if (!text || text.length > PROJECT_UPDATE_MAX_LENGTH) return null;
  const wanted = keysOf(template);
  const given = keysOf(text);
  if (wanted.size !== given.size || [...wanted].some((key) => !given.has(key))) return null;
  // Nothing that points somewhere or at someone, unless the template already did.
  if (REACHING_OUT.test(text) && !REACHING_OUT.test(template)) return null;
  return text;
}

/**
 * Calls already made today for this workspace, as recorded: the bound
 * holds across a worker's restart and between workers, which the shared
 * in-memory budget alone would not.
 */
async function callsToday(db: Database, workspaceId: string) {
  const today = new Date();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(workflowProviderCalls)
    .where(
      and(
        eq(workflowProviderCalls.workspaceId, workspaceId),
        gte(
          workflowProviderCalls.createdAt,
          new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())),
        ),
      ),
    );
  return row?.n ?? 0;
}

/** The draft, when it is still waiting, not yet reworded, and its workspace still wants rewording. */
async function draftToReword(db: Database, job: WeeklyRewordJob) {
  const [row] = await db
    .select({ body: projectUpdateDrafts.body, board: projects.name })
    .from(projectUpdateDrafts)
    .innerJoin(projects, eq(projects.id, projectUpdateDrafts.projectId))
    .innerJoin(
      workflows,
      and(
        eq(workflows.workspaceId, projectUpdateDrafts.workspaceId),
        eq(workflows.key, 'weekly_update'),
      ),
    )
    .innerJoin(workspaces, eq(workspaces.id, projectUpdateDrafts.workspaceId))
    .where(
      and(
        eq(projectUpdateDrafts.id, job.draftId),
        eq(projectUpdateDrafts.workspaceId, job.workspaceId),
        eq(projectUpdateDrafts.status, 'pending'),
        isNull(projectUpdateDrafts.generatedBody),
        eq(workflows.reword, true),
        eq(workflows.enabled, true),
        isNull(workflows.pausedAt),
        eq(workspaces.workflowsPaused, false),
      ),
    );
  return row ?? null;
}

export function weeklyRewordHandler(options: {
  /** The operator's language model; without one the template stays. */
  reword?: Rewriter;
  budget: ProviderBudget;
  /** The day's bound, the same number as the budget's. */
  perDay: number;
}): JobHandler {
  return async (payload, { db }) => {
    const job = payload as WeeklyRewordJob;
    if (!options.reword) return;
    const draft = await draftToReword(db, job);
    if (!draft) return;
    const recorded = await callsToday(db, job.workspaceId);
    if (recorded >= options.perDay || !options.budget.take(job.workspaceId)) {
      log.info('weekly reword: the day’s calls are used up; the template stays');
      return;
    }
    const rewording = await options.reword(draft).catch((error: unknown) => {
      // Counted as failed below and the template kept, but logged so the
      // reason is not lost.
      log.warn('weekly reword: the provider call failed', { err: error, draftId: job.draftId });
      return null;
    });
    const kept = keptRewording(draft.body, rewording);
    await db.insert(workflowProviderCalls).values({
      workspaceId: job.workspaceId,
      workflowKey: 'weekly_update',
      draftId: job.draftId,
      outcome: kept ? 'ok' : 'failed',
    });
    if (!kept) return;
    // Only beside the text it reworded: a draft written again since keeps its own.
    await db
      .update(projectUpdateDrafts)
      .set({ generatedBody: kept })
      .where(
        and(
          eq(projectUpdateDrafts.id, job.draftId),
          eq(projectUpdateDrafts.status, 'pending'),
          eq(projectUpdateDrafts.body, draft.body),
        ),
      );
  };
}
