import { z } from 'zod';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Project plans: describe an app and who is building it, get a draft of
 * the work (tasks, who does each, what waits for what, and when), edit it,
 * then file it on a board as an issue with sub-issues linked by "blocked by".
 *
 * The draft comes from the ML service's planner, which is advisory: every
 * arrow carries its reason, and nothing is filed until a person says so.
 */

/** The kinds of work a person on a plan can do. */
export const PLAN_ROLES = ['design', 'frontend', 'backend', 'testing'] as const;
export type PlanRole = (typeof PLAN_ROLES)[number];

/** Where the app runs. */
export const PLAN_PLATFORMS = ['web', 'phone', 'api'] as const;

/** At most this many people on one plan. */
export const PLAN_PEOPLE_MAX = 20;
/** At most this many tasks added by hand to a draft. */
export const PLAN_EXTRAS_MAX = 30;
/** At most this many tasks filed from one plan. */
export const PLAN_TASKS_MAX = 80;
/**
 * Waits in one plan, all told. A task may wait for any other in its plan, so
 * one that joins many lanes (connecting screens to the API) can wait for
 * more than the 20 a single issue takes by hand; a full draft has about 150.
 */
const PLAN_LINKS_MAX = 400;
/** A plan's day, as an estimate: days times this many hours. */
export const PLAN_HOURS_PER_DAY = 8;
/** The longest one task may be planned at, in days. */
export const PLAN_TASK_DAYS_MAX = 60;

const DESCRIPTION_MAX = 2000;
const TITLE_MAX = 200;
const NOTE_MAX = 2000;
const ANSWERS_MAX = 20;

const title = z.string().trim().min(1).max(TITLE_MAX);
const days = z.number().positive().max(PLAN_TASK_DAYS_MAX);
/** A task's key within one plan, such as "core-api" or "extra-1". */
const planKey = z
  .string()
  .regex(/^[a-z0-9-]{1,40}$/, 'a plan key is lower-case letters, digits and dashes');
const featureId = z.string().regex(/^[a-z]{1,32}$/, 'a feature id is lower-case letters');

const draftBody = z.object({
  description: z.string().trim().min(1).max(DESCRIPTION_MAX),
  /** Left out when not yet known: the draft then reads it, or asks. */
  platform: z.enum(PLAN_PLATFORMS).nullable().optional(),
  /** Answers to the draft's questions so far: feature id to wanted. */
  answers: z
    .record(featureId, z.boolean())
    .refine((answers) => Object.keys(answers).length <= ANSWERS_MAX, 'too many answers')
    .optional(),
  /** Members of this workspace, and the kinds of work each does. */
  people: z
    .array(z.object({ userId: uuid, roles: z.array(z.enum(PLAN_ROLES)).max(PLAN_ROLES.length) }))
    .max(PLAN_PEOPLE_MAX)
    .optional(),
  /** Tasks added by hand, placed among the rest. */
  extras: z
    .array(z.object({ title, role: z.enum(PLAN_ROLES), days: days.optional() }))
    .max(PLAN_EXTRAS_MAX)
    .optional(),
});

/** A draft plan, as the planner gives it; the public demo shows a narrower copy. */
export const planDraftSchema = z.object({
  /** What the tasks call the app ("calculator"). */
  app: z.string(),
  platform: z.enum(PLAN_PLATFORMS),
  platformLabel: z.string(),
  features: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      /** The model's lean, 0 to 1: a ranking signal, not a certainty. */
      score: z.number(),
      included: z.boolean(),
      /** Answered, settled by the model, or asked and following its lean until answered. */
      source: z.enum(['answer', 'model', 'unsure']),
    }),
  ),
  /** Worth asking, the least sure first: "platform", or a feature id. */
  questions: z.array(z.object({ id: z.string(), text: z.string(), score: z.number() })),
  /** In an order they can be done in. */
  tasks: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      role: z.enum(PLAN_ROLES),
      days: z.number(),
      assigneeId: uuid.nullable(),
      waitsFor: z.array(z.object({ key: z.string(), reason: z.string(), because: z.string() })),
      /** Working days from the start, each person doing one task at a time. */
      start: z.number(),
      end: z.number(),
      critical: z.boolean(),
      /** Added by hand rather than drafted. */
      extra: z.boolean(),
    }),
  ),
  /** The longest chain of waits, by days, ignoring who does what. */
  criticalPath: z.array(z.string()),
  /** Working days until the last task ends. */
  finishDay: z.number(),
});

const createBody = z.object({
  /**
   * Chosen by the client once per plan and kept on a retry: it becomes the
   * parent issue's id, so filing the same plan twice is refused (409) rather
   * than making a second copy.
   */
  planId: uuid.optional(),
  /** The issue the tasks become sub-issues of. */
  title,
  description: z.string().max(20_000).optional(),
  /** When the whole plan should be done: the parent issue's due day. */
  dueOn: dueDateSchema.optional(),
  tasks: z
    .array(
      z.object({
        key: planKey,
        title,
        assigneeId: uuid.nullable().optional(),
        days: days.nullable().optional(),
        /** The working day it should end on, from the plan's start day. */
        dueOn: dueDateSchema.optional(),
        /** Keys of tasks in this plan it waits for. */
        waitsFor: z.array(planKey).max(PLAN_TASKS_MAX).optional(),
        /** Its description, such as why it waits. */
        note: z.string().max(NOTE_MAX).optional(),
      }),
    )
    .min(1)
    .max(PLAN_TASKS_MAX)
    .refine(
      (tasks) =>
        tasks.reduce((sum, task) => sum + (task.waitsFor?.length ?? 0), 0) <= PLAN_LINKS_MAX,
      { message: `A plan has at most ${PLAN_LINKS_MAX} waits` },
    ),
});

const created = z.object({
  parent: z.object({ id: uuid, key: z.string(), title: z.string() }),
  issues: z.array(z.object({ planKey: z.string(), id: uuid, key: z.string(), title: z.string() })),
  /** Blocked-by links made between them. */
  links: z.number().int().nonnegative(),
});

export type PlanDraft = z.infer<typeof planDraftSchema>;
export type PlanDraftRequest = z.infer<typeof draftBody>;
export type PlanCreateRequest = z.infer<typeof createBody>;

export const planContracts = {
  'plans.draft': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/plans/draft',
    summary:
      'Draft a project plan from a description of an app and the members building it: tasks, who does each, what waits for what, and when. Files nothing.',
    params: workspaceParams,
    body: draftBody,
    response: planDraftSchema,
  }),
  'plans.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/plans',
    summary:
      'File a plan on a board in one step: an issue, its tasks as sub-issues with assignees, estimates and due days, and blocked-by links between them; refused if the links make a loop, and with 409 if a plan with the same planId is already filed.',
    params: workspaceParams.extend({ projectId: z.string() }),
    body: createBody,
    status: 201,
    response: created,
  }),
} as const;
