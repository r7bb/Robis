import { z } from 'zod';
import { ISSUE_PRIORITIES, ISSUE_STATUSES, USER_KINDS } from '../domain.ts';
import { IDEA_STATES } from '../ideas.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** Ids stay plain strings: one that is not an issue or project is a 404, not a 400. */
const issueParams = workspaceParams.extend({ issueId: z.string() });
const projectParams = workspaceParams.extend({ projectId: z.string() });

/** The longest a decline's reason may be: a sentence or two, told to whoever filed it. */
export const TRIAGE_REASON_MAX = 280;
/** The furthest ahead an issue may be snoozed: past that, decline it. */
export const TRIAGE_SNOOZE_DAYS_MAX = 90;
/** How many of an inbox one page shows; an inbox longer than this is the first thing to fix. */
export const TRIAGE_SHOWN_MAX = 200;
/** How many issues the copy-of picker offers at once. */
export const TRIAGE_MATCHES_MAX = 8;

/** One undecided issue, as the inbox lists it. */
const triageItem = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  priority: z.enum(ISSUE_PRIORITIES),
  dueOn: z.string().nullable(),
  createdAt: timestamp,
  triageEnteredAt: timestamp,
  snoozedUntil: timestamp.nullable(),
  /** Who filed it, and whether a person or an agent did. */
  createdBy: z.object({ id: uuid, name: z.string(), kind: z.enum(USER_KINDS) }),
  /** Sent by someone without an account through the project's request form. */
  fromRequestForm: z.boolean().default(false),
  /** Posted on the board's feedback page: its votes, and whether the page shows it. */
  idea: z
    .object({ votes: z.number().int(), state: z.enum(IDEA_STATES) })
    .nullable()
    .default(null),
});
export type TriageItem = z.infer<typeof triageItem>;

/** What a decision answers with: the issue as it now stands. */
const decided = z.object({
  issue: z.object({
    id: uuid,
    key: z.string(),
    status: z.string(),
    priority: z.enum(ISSUE_PRIORITIES),
    assigneeId: uuid.nullable(),
    cycleId: uuid.nullable(),
    duplicateOfId: uuid.nullable(),
  }),
});

export const triageContracts = {
  'triage.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/triage',
    summary:
      "A project's triage inbox, oldest first: issues waiting for someone to decide. Snoozed ones only with snoozed=yes.",
    params: projectParams,
    query: z.object({ snoozed: z.enum(['yes']).optional() }),
    response: z.object({
      items: z.array(triageItem),
      /** Undecided issues that are snoozed, shown or not. */
      snoozed: z.number().int().nonnegative(),
      /** Whose week it is on the board's triage rota, or null for nobody. */
      watcher: z.object({ id: uuid, name: z.string() }).nullable().default(null),
    }),
  }),
  'triage.accept': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/triage/accept',
    summary:
      'Take an issue from triage onto its board, at the top, optionally with a priority, an assignee and a cycle.',
    params: issueParams,
    body: z.object({
      priority: z.enum(ISSUE_PRIORITIES).optional(),
      assigneeId: uuid.nullable().optional(),
      cycleId: uuid.nullable().optional(),
    }),
    response: decided,
  }),
  'triage.decline': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/triage/decline',
    summary: 'Decline an issue from triage, with a reason told to whoever filed it.',
    params: issueParams,
    body: z.object({ reason: z.string().trim().min(1).max(TRIAGE_REASON_MAX) }),
    response: decided,
  }),
  'triage.duplicate': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/triage/duplicate',
    summary: 'Decline an issue from triage as a copy of another issue in the workspace.',
    params: issueParams,
    body: z.object({ duplicateOfId: uuid }),
    response: decided,
  }),
  'triage.similar': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/triage/similar',
    summary:
      'Issues this one in triage may be a copy of: the duplicate model’s matches with their scores, or with q, issues whose key or title match.',
    params: issueParams,
    query: z.object({ q: z.string().trim().max(200).optional() }),
    response: z.object({
      matches: z.array(
        z.object({
          id: uuid,
          key: z.string(),
          title: z.string(),
          status: z.enum(ISSUE_STATUSES),
          /** The duplicate model's similarity, 0 to 1; null for a match by words. */
          score: z.number().min(0).max(1).nullable(),
        }),
      ),
    }),
  }),
  'triage.snooze': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/triage/snooze',
    summary: `Hide an issue in triage until a moment up to ${TRIAGE_SNOOZE_DAYS_MAX} days ahead.`,
    params: issueParams,
    body: z.object({ until: z.iso.datetime({ offset: true }) }),
    response: z.object({ snoozedUntil: timestamp }),
  }),
  'triage.askedFor': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/asked-for',
    summary:
      'How many times each issue on a board was asked for again: issues from any board marked a copy of it, in triage or from their own page. Only issues with one or more.',
    params: projectParams,
    response: z.object({
      counts: z.array(z.object({ issueId: uuid, count: z.number().int().positive() })),
    }),
  }),
  'triage.unsnooze': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/issues/:issueId/triage/snooze',
    summary: 'Show a snoozed issue in triage again now.',
    params: issueParams,
    status: 204,
    response: null,
  }),
} as const;
