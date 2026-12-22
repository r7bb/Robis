/**
 * Client for the ML service's project planner (`POST /plan`).
 *
 * Unlike duplicate hints, a plan is what the person asked for, so a failure
 * is said rather than hidden: the route answers 503 and the screen offers
 * to try again. Nothing the service sends is trusted into the response
 * until it has been checked field by field.
 */

import { PLAN_PLATFORMS, PLAN_ROLES, type PlanDraft } from '@robis/shared';
import { currentTraceparent } from '@robis/telemetry';
import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import type { CallContext, MlOutcome } from './suggestions.ts';

/** What the planner is asked, with people already checked to be members. */
export type PlanAsk = {
  description: string;
  platform?: (typeof PLAN_PLATFORMS)[number] | null;
  answers?: Record<string, boolean>;
  people: { id: string; roles: (typeof PLAN_ROLES)[number][] }[];
  extras: { title: string; role: (typeof PLAN_ROLES)[number]; days?: number }[];
};

export type PlanResult =
  | { kind: 'plan'; plan: PlanDraft }
  /** Off, down, slow, or answered with something unusable. */
  | { kind: 'unavailable' }
  /** The planner refused what it was asked, such as an unknown feature. */
  | { kind: 'refused' };

export type PlanClient = { plan(ask: PlanAsk, context?: CallContext): Promise<PlanResult> };

export type PlanConfig = { url: string | null; token: string | null; timeoutMs: number };

/** The feature switched off: no URL configured. */
export const noPlanner: PlanClient = {
  async plan() {
    return { kind: 'unavailable' };
  },
};

const wait = z.object({ key: z.string(), reason: z.string(), because: z.string() });

/** The service's answer, snake_case, as `robis_ml/planner/routes.py` writes it. */
const answer = z.object({
  app: z.string(),
  platform: z.enum(PLAN_PLATFORMS),
  platform_label: z.string(),
  features: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      score: z.number(),
      included: z.boolean(),
      source: z.enum(['answer', 'model', 'unsure']),
    }),
  ),
  questions: z.array(z.object({ id: z.string(), text: z.string(), score: z.number() })),
  tasks: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      role: z.enum(PLAN_ROLES),
      days: z.number(),
      assignee: z.string().nullable(),
      waits_for: z.array(wait),
      start: z.number(),
      end: z.number(),
      critical: z.boolean(),
      extra: z.boolean(),
    }),
  ),
  critical_path: z.array(z.string()),
  finish_day: z.number(),
});

/** The service's answer as the API's contract shapes it, or null if it does not parse. */
export function parsePlan(payload: unknown, people: ReadonlySet<string>): PlanDraft | null {
  const parsed = answer.safeParse(payload);
  if (!parsed.success) return null;
  const body = parsed.data;
  return {
    app: body.app,
    platform: body.platform,
    platformLabel: body.platform_label,
    features: body.features,
    questions: body.questions,
    tasks: body.tasks.map((task) => ({
      key: task.key,
      title: task.title,
      role: task.role,
      days: task.days,
      // Only someone who was asked about: anything else is not a member.
      assigneeId: task.assignee && people.has(task.assignee) ? task.assignee : null,
      waitsFor: task.waits_for,
      start: task.start,
      end: task.end,
      critical: task.critical,
      extra: task.extra,
    })),
    criticalPath: body.critical_path,
    finishDay: body.finish_day,
  };
}

/** The request body the service expects: strict, so nothing it does not know. */
function serviceBody(ask: PlanAsk) {
  return {
    description: ask.description,
    platform: ask.platform ?? null,
    answers: ask.answers ?? {},
    // Ids only: the planner needs no names, so none leave the API.
    people: ask.people.map((person, n) => ({
      id: person.id,
      name: `person ${n + 1}`,
      roles: person.roles,
    })),
    extras: ask.extras.map((extra) => ({
      title: extra.title,
      role: extra.role,
      days: extra.days ?? 1,
    })),
  };
}

export function createPlanClient(
  config: PlanConfig,
  log: FastifyBaseLogger,
  onOutcome: (outcome: MlOutcome) => void = () => {},
): PlanClient {
  if (!config.url) return noPlanner;
  const base = config.url.replace(/\/$/, '');

  return {
    async plan(ask, context) {
      const traceparent = currentTraceparent();
      try {
        const response = await fetch(`${base}/plan`, {
          method: 'POST',
          signal: AbortSignal.timeout(config.timeoutMs),
          headers: {
            'content-type': 'application/json',
            ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
            ...(context?.requestId ? { 'x-request-id': context.requestId } : {}),
            ...(traceparent ? { traceparent } : {}),
          },
          body: JSON.stringify(serviceBody(ask)),
        });
        if (response.status === 422) {
          onOutcome('ok');
          return { kind: 'refused' };
        }
        if (!response.ok) {
          onOutcome('error');
          log.warn({ status: response.status }, 'planner returned an error');
          return { kind: 'unavailable' };
        }
        const plan = parsePlan(await response.json(), new Set(ask.people.map((p) => p.id)));
        if (!plan) {
          onOutcome('error');
          log.warn('planner answered with something that does not parse');
          return { kind: 'unavailable' };
        }
        onOutcome('ok');
        return { kind: 'plan', plan };
      } catch (error) {
        onOutcome('unreachable');
        log.warn({ err: error }, 'planner unreachable');
        return { kind: 'unavailable' };
      }
    },
  };
}
