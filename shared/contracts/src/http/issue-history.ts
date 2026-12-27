import { z } from 'zod';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** How many of an issue's latest changes its history shows. */
export const HISTORY_SHOWN = 50;

/** A change to an issue, or to a comment on it, as the audit trail keeps it. */
const change = z.object({
  seq: z.number().int(),
  at: timestamp,
  /** Who made it, by today's name; null for the system, "Deleted user" for an account gone. */
  actorName: z.string().nullable(),
  /** A person, an agent, the system, or an automation rule, as the audit trail names them. */
  actorKind: z.enum(['human', 'agent', 'system', 'rule']),
  eventType: z.string(),
  /** For a move between columns: the one it left and the one it went to. */
  from: z.string().nullable(),
  to: z.string().nullable(),
  /**
   * For a move into one of the board's own statuses, its name as it was
   * then; null for a category's own, or a change of something else.
   */
  state: z.string().nullable().default(null),
  /** Which fields an edit changed, never their values. */
  fields: z.array(z.string()),
  /** Why Robis made a change of its own, when it says: `untouched` for auto-close. */
  reason: z.string().nullable().default(null),
  /** For an auto-close: after how many days left untouched. */
  afterDays: z.number().int().nullable().default(null),
  /** For one of its board's own fields set or cleared: the field's name as it was then. */
  field: z.string().nullable().default(null),
  /** That field's kind. */
  fieldKind: z.string().nullable().default(null),
  /**
   * What it was set to, in words, for a choice, a number or a day; null for
   * a tick, a person, text or a link, whose values history never copies.
   */
  value: z.string().nullable().default(null),
  /** For a change of type: its name then, and the one it had before; null for none. */
  type: z.string().nullable().default(null),
  fromType: z.string().nullable().default(null),
});

export const issueHistoryContracts = {
  'issues.duplicate': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/duplicate',
    summary:
      'File a copy of an issue on its board, as new work: its title marked a copy, its description, priority, labels, estimate and parent; in To do, with no one assigned and no due date.',
    params: workspaceParams.extend({ issueId: z.string() }),
    status: 201,
    response: z.object({ issue: z.object({ id: z.string(), key: z.string() }) }),
  }),
  'issues.history': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/history',
    summary: `An issue's latest ${HISTORY_SHOWN} changes, newest first, for anyone who can read it: who made each, and what it changed, never what was written.`,
    params: workspaceParams.extend({ issueId: z.string() }),
    response: z.object({ changes: z.array(change) }),
  }),
} as const;
