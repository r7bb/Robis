/**
 * demo:day's decisions, all through the API. A seeded
 * workspace with no decisions yet gets its set (seed-decisions.ts): one
 * decided, one decided and then superseded, one with a day to look at it
 * again, and one proposed from a message posted in #general. A workspace
 * with any decisions is left as it is, so running again adds none.
 */

import type { DemoDecision, DemoDecisionSet } from '@robis/api/demo-decisions';
import { shiftDay } from '@robis/shared';
import { DECISIONS_BY_SLUG } from '../db/seed-decisions.ts';
import type { Actor } from './client.ts';

/** Someone who calls the API: a signed-in person. */
export type Caller = Pick<Actor, 'userId' | 'call'>;

type Made = { decision: { id: string } };

/**
 * The set for this workspace, through the API, if it has no decisions yet.
 * `owner` proposes, owns and decides each; `writer` posts the message the
 * last one is made from. How many were made.
 */
export async function makeDecisions(
  owner: Caller,
  writer: Caller,
  workspaceId: string,
  set: DemoDecisionSet,
  today: string,
): Promise<number> {
  const base = `/workspaces/${workspaceId}`;
  const { decisions } = await owner.call<{ decisions: unknown[] }>('GET', `${base}/decisions`);
  if (decisions.length > 0) return 0;
  const { projects } = await owner.call<{ projects: { id: string }[] }>('GET', `${base}/projects`);
  const { channels } = await owner.call<{ channels: { id: string; name: string }[] }>(
    'GET',
    `${base}/channels`,
  );
  const room = channels.find((channel) => channel.name === 'general') ?? channels[0];
  if (!room) return 0;
  const about = { ownerId: owner.userId, projectId: projects[0]?.id ?? null };
  const bodyOf = (decision: DemoDecision, extra: Record<string, unknown> = {}) => ({
    title: decision.title,
    statement: decision.statement,
    rationale: decision.rationale,
    confidence: decision.confidence,
    options: decision.options,
    ...about,
    ...extra,
  });
  const propose = async (path: string, body: object) =>
    (await owner.call<Made>('POST', path, body)).decision.id;
  const decide = (id: string) => owner.call('POST', `${base}/decisions/${id}/decide`);

  const first = await propose(`${base}/decisions`, bodyOf(set.superseded));
  await decide(first);
  await decide(await propose(`${base}/decisions`, bodyOf(set.decided)));
  const revisitOn = shiftDay(today, set.revisit.revisitInDays);
  await decide(await propose(`${base}/decisions`, bodyOf(set.revisit, { revisitOn })));
  const replacement = bodyOf(set.replacement);
  await decide(await propose(`${base}/decisions/${first}/supersede`, replacement));
  const { message } = await writer.call<{ message: { id: string } }>(
    'POST',
    `${base}/channels/${room.id}/messages`,
    { body: set.fromMessage.message },
  );
  const sources = [{ kind: 'message', refId: message.id }];
  await propose(`${base}/decisions`, bodyOf(set.fromMessage, { sources }));
  return 5;
}

/** The decisions set a seeded workspace has, by its slug; null for any other. */
export const decisionSetFor = (slug: string): DemoDecisionSet | null =>
  DECISIONS_BY_SLUG[slug] ?? null;
