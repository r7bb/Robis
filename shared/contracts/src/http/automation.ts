import { z } from 'zod';
import { PAYLOAD_PATH, PAYLOAD_PATH_MAX } from '../automation-paths.ts';
import { SCHEDULE_EVERY, SCHEDULE_HOURS, SCHEDULE_TIME } from '../automation-schedule.ts';
import { isTimeZone } from '../calendar.ts';
import { ISSUE_PRIORITIES, ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Automation rules (B9): when something happens (to an issue or a
 * document, on a schedule, or a webhook arrives), and it matches the
 * conditions, do what the rule says. A rule may branch: if its conditions
 * hold, its own actions; else the first branch whose conditions hold; a
 * last branch with no conditions is the "otherwise". Rules run as a
 * recorded actor of their own; a rule never acts on its own change, and a
 * chain of rules stops at a fixed depth with a note in the rule's runs.
 * Administrators manage them.
 */

/** Triggers about one issue: the rule can change that issue. */
export const ISSUE_TRIGGERS = [
  'issue.created',
  'issue.status_changed',
  'issue.label_added',
  'issue.customer_request_added',
] as const;
export const AUTOMATION_TRIGGERS = [
  ...ISSUE_TRIGGERS,
  'document.changed',
  'schedule',
  'webhook.received',
] as const;
export type RuleTrigger = (typeof AUTOMATION_TRIGGERS)[number];

export const AUTOMATION_MAX_DEPTH = 3;
export const AUTOMATION_RULES_MAX = 50;
export const AUTOMATION_CONDITIONS_MAX = 5;
/** Further actions beside a rule's first, and branches after its own. */
export const AUTOMATION_MORE_ACTIONS_MAX = 2;
export const AUTOMATION_BRANCHES_MAX = 4;
export const AUTOMATION_BRANCH_ACTIONS_MAX = 3;
/** How far back trying a rule looks, and how many of its issues it names. */
export const AUTOMATION_PREVIEW_DAYS = 14;
export const AUTOMATION_PREVIEW_SHOWN = 10;
/** The largest incoming webhook body read, in bytes. */
export const AUTOMATION_HOOK_MAX_BYTES = 64 * 1024;
/** Issues one "move what matches" action moves in a run, at most. */
export const AUTOMATION_MOVE_MAX = 100;

export const CONDITION_FIELDS = [
  'status',
  'priority',
  'assignee',
  'label',
  'title',
  'payload',
] as const;
export const CONDITION_OPS = ['is', 'is_not', 'contains'] as const;

const payloadPath = z
  .string()
  .trim()
  .max(PAYLOAD_PATH_MAX)
  .regex(PAYLOAD_PATH, 'A field is named like alert.title or items[0].name');

const condition = z
  .object({
    field: z.enum(CONDITION_FIELDS),
    op: z.enum(CONDITION_OPS),
    /** A status, a priority, a user id or `nobody`, a label's name, or words. */
    value: z.string().trim().min(1).max(200),
    /** For a webhook's payload: the field to look at. */
    path: payloadPath.optional(),
  })
  .refine((c) => (c.field === 'payload') === (c.path !== undefined), {
    message: 'A payload condition names a field, and only it does',
  });

export const automationAction = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('set_status'), status: z.enum(ISSUE_STATUSES) }),
  z.object({ kind: z.literal('set_priority'), priority: z.enum(ISSUE_PRIORITIES) }),
  z.object({ kind: z.literal('assign'), userId: uuid.nullable() }),
  z.object({ kind: z.literal('comment'), body: z.string().trim().min(1).max(2000) }),
  /** A notice in the bell (as a nudge, so a person's nudge setting governs it). */
  z.object({
    kind: z.literal('notify'),
    who: z.enum(['assignee', 'reporter']),
    message: z.string().trim().min(1).max(200),
  }),
  z.object({
    kind: z.literal('post_to_channel'),
    channelId: uuid,
    body: z.string().trim().min(1).max(500),
  }),
  /**
   * A POST to an https address outside the server's own network, with the
   * ids of what happened (never its words), signed with this rule's secret.
   * The secret is made by the server and shown to administrators.
   */
  z.object({
    kind: z.literal('webhook'),
    url: z
      .string()
      .trim()
      .max(500)
      .refine(
        (url) => /^https:\/\/[^\s/]+(\/\S*)?$/i.test(url),
        'A webhook must be an https:// address',
      ),
    secret: z.string().max(64).optional(),
  }),
  /**
   * File an issue on a board: from a template, with a title, or (for an
   * incoming webhook) with its title and description read from the payload.
   * What the payload says comes first, then the title, then the template's.
   */
  z.object({
    kind: z.literal('file_issue'),
    projectId: uuid,
    templateId: uuid.nullable().default(null),
    title: z.string().trim().max(200).default(''),
    titlePath: payloadPath.optional(),
    descriptionPath: payloadPath.optional(),
  }),
  /** For an incoming webhook: comment on the issue whose key (ENG-12) is in the payload. */
  z.object({
    kind: z.literal('comment_by_key'),
    keyPath: payloadPath,
    bodyPath: payloadPath.optional(),
    /** Said when the payload has no words at `bodyPath`, or before them when it has. */
    body: z.string().trim().max(2000).default(''),
  }),
  /** Move a board's issues that match every condition to a status. */
  z.object({
    kind: z.literal('move_matching'),
    projectId: uuid,
    conditions: z
      .array(condition)
      .min(1)
      .max(AUTOMATION_CONDITIONS_MAX),
    status: z.enum(ISSUE_STATUSES),
  }),
]);
export type AutomationAction = z.infer<typeof automationAction>;
export type AutomationCondition = z.infer<typeof condition>;

export const automationSchedule = z.object({
  every: z.enum(SCHEDULE_EVERY),
  time: z.string().regex(SCHEDULE_TIME, 'A time is HH:MM').default('09:00'),
  weekday: z.number().int().min(0).max(6).default(1),
  hours: z
    .number()
    .int()
    .refine((n) => (SCHEDULE_HOURS as readonly number[]).includes(n), 'Not a number of hours')
    .default(1),
  timeZone: z.string().refine(isTimeZone, 'Not a time zone'),
});

const branch = z.object({
  /** None at all: the "otherwise", run when nothing before it matched. */
  conditions: z.array(condition).max(AUTOMATION_CONDITIONS_MAX),
  actions: z.array(automationAction).min(1).max(AUTOMATION_BRANCH_ACTIONS_MAX),
});
export type AutomationBranch = z.infer<typeof branch>;

/** A rule's fields as sent: with no defaults, so a change names only what it changes. */
const ruleFields = z.object({
  name: z.string().trim().min(1).max(80),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  conditions: z.array(condition).max(AUTOMATION_CONDITIONS_MAX),
  action: automationAction,
  moreActions: z.array(automationAction).max(AUTOMATION_MORE_ACTIONS_MAX),
  branches: z.array(branch).max(AUTOMATION_BRANCHES_MAX),
  schedule: automationSchedule.nullable(),
  enabled: z.boolean(),
});

const ruleInput = ruleFields.extend({
  conditions: ruleFields.shape.conditions.default([]),
  moreActions: ruleFields.shape.moreActions.default([]),
  branches: ruleFields.shape.branches.default([]),
  schedule: ruleFields.shape.schedule.default(null),
  enabled: ruleFields.shape.enabled.default(true),
});

const rule = z.object({
  id: uuid,
  name: z.string(),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  conditions: z.array(condition),
  action: automationAction,
  moreActions: z.array(automationAction),
  branches: z.array(branch),
  schedule: automationSchedule.nullable(),
  /** For a scheduled rule that is on: when it runs next. */
  nextRunAt: timestamp.nullable(),
  /** For an incoming webhook: whether its address works (it is shown once, when made). */
  webhookOn: z.boolean(),
  enabled: z.boolean(),
  createdAt: timestamp,
  /** The last thirty days' runs by outcome. */
  runs: z.object({
    applied: z.number().int(),
    unmatched: z.number().int(),
    stopped: z.number().int(),
    failed: z.number().int(),
  }),
});

const issueRef = z.object({ id: uuid, key: z.string(), title: z.string() });

const run = z.object({
  id: z.number().int(),
  eventId: uuid.nullable(),
  /** What set it off: a change, the clock, or a webhook. */
  source: z.enum(['event', 'schedule', 'webhook']),
  depth: z.number().int(),
  outcome: z.enum(['applied', 'unmatched', 'own_change', 'stopped', 'failed']),
  /** Which actions ran: 0 the rule's own, 1 its first branch, and so on. */
  branch: z.number().int().nullable(),
  note: z.string().nullable(),
  at: timestamp,
  /** The issue the run was about, or filed, while it still exists. */
  issue: issueRef.nullable().default(null),
});

/** A rule not yet saved: what it listens for, when it acts and what it does. */
const previewInput = z.object({
  trigger: z.enum(AUTOMATION_TRIGGERS),
  conditions: z.array(condition).max(AUTOMATION_CONDITIONS_MAX).default([]),
  action: automationAction.optional(),
  moreActions: z.array(automationAction).max(AUTOMATION_MORE_ACTIONS_MAX).default([]),
  branches: z.array(branch).max(AUTOMATION_BRANCHES_MAX).default([]),
  schedule: automationSchedule.nullable().default(null),
  /** For an incoming webhook: a sample body, as text, to try the rule on. */
  sample: z.string().max(AUTOMATION_HOOK_MAX_BYTES).optional(),
});

/** What one action would do, tried on the next scheduled run or a sample payload. */
const previewStep = z.object({
  kind: z.string(),
  /** False when it would fail: no title found, no issue with that key, a board gone. */
  ok: z.boolean(),
  /** The title it would file, the issue key it would comment on, or the room it would post in. */
  text: z.string().nullable(),
  /** For moving what matches: how many would move, and the first few. */
  count: z.number().int().nullable(),
  issues: z.array(issueRef),
});

const preview = z.object({
  days: z.number().int(),
  /** Changes of the trigger's kind in those days. */
  seen: z.number().int(),
  /** How many of them the rule would have acted on. */
  matched: z.number().int(),
  /** The issues it would have acted on, newest first, at most ten. */
  issues: z.array(issueRef),
  /** Whether there were more changes than were looked at. */
  partial: z.boolean(),
  /** For a schedule: its next few runs. */
  nextRuns: z.array(timestamp).default([]),
  /** For a sample payload: whether it was JSON. */
  sampleOk: z.boolean().nullable().default(null),
  /** For a schedule or a sample: which actions would run (0 the rule's own), or null for none. */
  branch: z.number().int().nullable().default(null),
  steps: z.array(previewStep).default([]),
});

const ruleParams = workspaceParams.extend({ ruleId: z.string() });

/** An incoming webhook's address, after the site's own: the token is shown only once. */
export function automationHookPath(ruleId: string, token: string): string {
  return `/api/hooks/automations/${ruleId}/${token}`;
}

export const automationContracts = {
  'automations.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/automations',
    summary: "The workspace's automation rules, with a month of their runs by outcome.",
    params: workspaceParams,
    response: z.object({ rules: z.array(rule) }),
  }),
  'automations.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/automations',
    summary:
      'Add an automation rule: a trigger, conditions, its actions and any branches. An incoming webhook rule answers with its token, once.',
    params: workspaceParams,
    body: ruleInput,
    status: 201,
    response: z.object({ rule, webhookToken: z.string().nullable() }),
  }),
  'automations.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/automations/:ruleId',
    summary:
      'Change a rule, or turn it off or on. A rule changed to an incoming webhook answers with its new token, once.',
    params: ruleParams,
    body: ruleFields.partial(),
    response: z.object({ rule, webhookToken: z.string().nullable() }),
  }),
  'automations.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/automations/:ruleId',
    summary: 'Remove a rule; what it already did stays in the trail.',
    params: ruleParams,
    status: 204,
    response: null,
  }),
  'automations.preview': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/automations/preview',
    summary:
      'Try a rule before saving it: which issues it would have acted on in the last two weeks, or what its next scheduled run or a sample payload would do. Changes nothing.',
    params: workspaceParams,
    body: previewInput,
    response: preview,
  }),
  'automations.runs': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/automations/:ruleId/runs',
    summary:
      "A rule's last fifty runs, newest first, with any note (a chain stopped, an action that failed).",
    params: ruleParams,
    response: z.object({ runs: z.array(run) }),
  }),
  'automations.rotateHook': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/automations/:ruleId/hook-token',
    summary:
      "Make a new address for an incoming webhook rule; the old one stops working. The token is shown only in this answer.",
    params: ruleParams,
    response: z.object({ token: z.string() }),
  }),
  'automations.revokeHook': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/automations/:ruleId/hook-token',
    summary: "Turn an incoming webhook rule's address off until a new one is made.",
    params: ruleParams,
    status: 204,
    response: null,
  }),
};
