import {
  type Database,
  issueLabels,
  issues,
  labels,
  mayReadIssue,
  projects,
  triageWatcher,
} from '@robis/database';
import type { WorkflowTriageJob } from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { JobHandler } from '../runner.ts';
import { runWorkflow, type WorkflowOptions, type WorkflowRun } from './run.ts';

/**
 * The triage workflow (agent workflows, slice 3). When an issue is filed
 * on a board with triage on, its agent member reads the issue and the
 * composer's hints (likely duplicates, a priority), picks a label the most
 * similar issues share, and finds who is on triage duty this week. It
 * proposes those as one change for that person ("Priority High, label
 * Bug, assign Sam") and comments once with its reasons. Nothing it
 * proposes happens without a yes, except priority and labels when an
 * admin let it set them; the API decides which, not this worker.
 */

/** Similar issues worth taking a label from, at most. */
const LABEL_NEIGHBOURS = 5;
/** How alike an issue must be for its labels to count. */
const LABEL_SIMILARITY = 0.5;
/** Of those neighbours, how many must share a label for it to be proposed. */
const LABEL_AGREEMENT = 2;
/** Duplicates named in the comment, at most. */
const MAX_DUPLICATES = 3;

const similar = z.array(z.object({ id: z.string(), title: z.string(), score: z.number() }));
const suggestion = z
  .union([
    z.object({ priority: z.string(), score: z.number() }),
    z.object({ priority: z.null(), trainedOn: z.number(), needed: z.number() }),
  ])
  .nullable();
const hints = z.object({ similar, suggestion });
const issueRead = z.object({
  issue: z.object({
    id: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    priority: z.string(),
  }),
});
const proposed = z.object({
  proposal: z.object({ summary: z.string(), approverName: z.string().nullable() }).nullable(),
  applied: z.array(z.string()),
});

export type TriageFindings = z.infer<typeof hints>;
type Label = { id: string; name: string; shared: number; of: number };
type Person = { id: string; name: string };

/** What the proposal did: set at once, waiting for someone, or refused. */
export type TriageOutcome =
  | { applied: readonly string[]; waitsFor: string | null; summary: string | null }
  | { refused: true };

const PRIORITY_WORDS: Record<string, string> = {
  NONE: 'No priority',
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

/** A title on one line: someone's text must not pass for a line of the workflow's own. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
/** Names are people's text too, and must never mention anyone. */
const inert = (text: string) => oneLine(text).replace(/@/g, '@​');

/**
 * The label most of the closest similar issues share, if enough of them
 * do: ties go to the one whose issues are more alike, then by name.
 */
export function labelFromNeighbours(
  issueId: string,
  found: TriageFindings,
  labelsOf: ReadonlyMap<string, readonly { id: string; name: string }[]>,
  already: readonly string[],
): Label | null {
  const neighbours = found.similar
    .filter((s) => s.id !== issueId && s.score >= LABEL_SIMILARITY)
    .slice(0, LABEL_NEIGHBOURS);
  const tally = new Map<string, { name: string; shared: number; weight: number }>();
  for (const neighbour of neighbours) {
    for (const label of labelsOf.get(neighbour.id) ?? []) {
      const seen = tally.get(label.id) ?? { name: label.name, shared: 0, weight: 0 };
      tally.set(label.id, {
        name: label.name,
        shared: seen.shared + 1,
        weight: seen.weight + neighbour.score,
      });
    }
  }
  const [best] = [...tally.entries()]
    .filter(([id, entry]) => entry.shared >= LABEL_AGREEMENT && !already.includes(id))
    .sort(
      ([, a], [, b]) => b.shared - a.shared || b.weight - a.weight || a.name.localeCompare(b.name),
    );
  return best
    ? { id: best[0], name: best[1].name, shared: best[1].shared, of: neighbours.length }
    : null;
}

/** What happened to a part of the change, in a few words. */
function fate(field: string, outcome: TriageOutcome): string {
  if ('refused' in outcome) return 'Not proposed: the proposal was refused.';
  if (outcome.applied.includes(field)) return 'Set, as an admin allowed.';
  return outcome.waitsFor ? `Proposed to ${inert(outcome.waitsFor)}.` : 'Proposed.';
}

/**
 * The one comment: each finding with its reason and what became of it.
 * Plain text, scored, and clear that a person decides.
 */
export function workflowTriageComment(input: {
  issueId: string;
  currentPriority: string;
  found: TriageFindings;
  label: Label | null;
  onDuty: Person | null;
  assigned: boolean;
  outcome: TriageOutcome;
}): string {
  const { issueId, found, label, onDuty, outcome } = input;
  const lines = ['Triage workflow. A person decides what it proposes.', ''];

  const hint = found.suggestion;
  if (hint && 'score' in hint) {
    const word = PRIORITY_WORDS[hint.priority] ?? hint.priority;
    const already = hint.priority === input.currentPriority;
    lines.push(
      `Priority: ${word} looks likely (score ${hint.score.toFixed(2)}). ${already ? 'Already set.' : fate('priority', outcome)}`,
    );
  } else if (hint) {
    lines.push(
      `Priority: no suggestion yet. The model has ${hint.trainedOn} of the ${hint.needed} triaged issues it needs.`,
    );
  } else {
    lines.push('Priority: no suggestion.');
  }

  lines.push(
    label
      ? `Label: ${inert(label.name)}, on ${label.shared} of the ${label.of} most similar issues. ${fate('labelIds', outcome)}`
      : 'Label: no label is shared by enough similar issues.',
  );

  if (input.assigned) lines.push('Assignee: already assigned; left as it is.');
  else if (onDuty) {
    lines.push(
      `Assignee: ${inert(onDuty.name)} is on triage duty this week. ${fate('assigneeId', outcome)}`,
    );
  } else lines.push('Assignee: nobody is on this board’s triage rota.');

  const duplicates = found.similar.filter((s) => s.id !== issueId).slice(0, MAX_DUPLICATES);
  lines.push('');
  if (duplicates.length === 0) lines.push('Possible duplicates: none found.');
  else {
    lines.push('Possible duplicates:');
    for (const d of duplicates)
      lines.push(`- ${inert(d.title)} (similarity ${d.score.toFixed(2)})`);
  }
  return lines.join('\n');
}

/** The issue's board and labels, read here: no tool gives a rota or a neighbour's labels. */
async function contextOf(db: Database, workspaceId: string, issueId: string) {
  const [row] = await db
    .select({
      assigneeId: issues.assigneeId,
      triageRota: projects.triageRota,
      triageRotaFrom: projects.triageRotaFrom,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)));
  return row ?? null;
}

/** Each issue's labels, of this workspace only. */
async function labelsByIssue(db: Database, workspaceId: string, issueIds: readonly string[]) {
  const byIssue = new Map<string, { id: string; name: string }[]>();
  if (issueIds.length === 0) return byIssue;
  const rows = await db
    .select({ issueId: issueLabels.issueId, id: labels.id, name: labels.name })
    .from(issueLabels)
    .innerJoin(labels, eq(labels.id, issueLabels.labelId))
    .where(
      and(
        eq(issueLabels.workspaceId, workspaceId),
        eq(labels.workspaceId, workspaceId),
        inArray(issueLabels.issueId, [...issueIds]),
      ),
    );
  for (const row of rows) {
    byIssue.set(row.issueId, [...(byIssue.get(row.issueId) ?? []), { id: row.id, name: row.name }]);
  }
  return byIssue;
}

/** Propose the change; a refusal (one already waiting, the day's bound) is noted, not thrown. */
async function propose(run: WorkflowRun, issueId: string, change: Record<string, unknown>) {
  if (Object.keys(change).length === 0) return { applied: [], waitsFor: null, summary: null };
  try {
    const answer = proposed.parse(
      await run.write('propose_change', {
        issueId,
        step: 'triage',
        ...change,
        // Keyed on the issue: a retried job proposes once.
        idempotencyKey: `workflow-triage-proposal:${issueId}`,
      }),
    );
    return {
      applied: answer.applied,
      waitsFor: answer.proposal?.approverName ?? null,
      summary: answer.proposal?.summary ?? null,
    };
  } catch (error) {
    log.warn('triage workflow: the change was not proposed', {
      reason: error instanceof Error ? error.message : 'unknown',
    });
    return { refused: true as const };
  }
}

/** One run over one new issue. */
async function triageIssue(db: Database, run: WorkflowRun, issueId: string, today: string) {
  const context = await contextOf(db, run.workspaceId, issueId);
  if (!context) return;
  // Not on a private board its agent was not added to (board-access.ts).
  if (!(await mayReadIssue(db, run.workspaceId, issueId, run.agentId))) return;
  const { issue } = issueRead.parse(await run.read('read_issue', { issueId }));
  const found = hints.parse(
    await run.read('suggest', {
      title: issue.title,
      ...(issue.description ? { description: issue.description } : {}),
    }),
  );
  const near = found.similar.map((s) => s.id);
  const labelsOf = await labelsByIssue(db, run.workspaceId, [...near, issueId]);
  const already = (labelsOf.get(issueId) ?? []).map((label) => label.id);
  const label = labelFromNeighbours(issueId, found, labelsOf, already);
  const onDuty = await triageWatcher(db, run.workspaceId, context, today);
  const assigned = context.assigneeId !== null;

  const priority =
    found.suggestion && 'score' in found.suggestion ? found.suggestion.priority : null;
  const change = {
    ...(priority && priority !== issue.priority ? { priority } : {}),
    ...(label ? { labelIds: [label.id] } : {}),
    ...(onDuty && !assigned ? { assigneeId: onDuty.id } : {}),
  };
  const outcome = await propose(run, issueId, change);
  await run.write('comment', {
    issueId,
    body: workflowTriageComment({
      issueId,
      currentPriority: issue.priority,
      found,
      label,
      onDuty,
      assigned,
      outcome,
    }),
    // Keyed on the issue: a retried job comments once.
    idempotencyKey: `workflow-triage:${issueId}`,
  });
}

export function workflowTriageHandler(options: WorkflowOptions): JobHandler {
  return async (payload, { db }) => {
    const { workspaceId, issueId } = payload as WorkflowTriageJob;
    const now = new Date();
    await runWorkflow(
      db,
      options,
      { workspaceId, key: 'triage' },
      (run) => triageIssue(db, run, issueId, now.toISOString().slice(0, 10)),
      now,
    );
  };
}
