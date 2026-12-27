/**
 * demo:day's decisions and course team, all through the API. A seeded
 * workspace with no decisions yet gets its set (seed-decisions.ts): one
 * decided, one decided and then superseded, one with a day to look at it
 * again, and one proposed from a message posted in #general. A workspace
 * with any decisions is left as it is, so running again adds none.
 *
 * In a course workspace (the seed makes one: its charter, its first check
 * in round, over, and its observer), the day carries on: teammates who
 * have not agreed to the charter yet agree, and if nobody is observing, a
 * guest is made the observer.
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

type Course = {
  on: boolean;
  charterDocumentId: string | null;
  observers: { userId: string }[];
  guests: { userId: string }[];
};

type CharterState = {
  charter: { version: string; people: { userId: string; agreedVersion: string | null }[] } | null;
  mayAgree: boolean;
};

/**
 * A course workspace's day: teammates agree to the charter as it reads
 * now, if they have not, and a guest is made the observer if nobody is.
 * Null when the workspace is not for a course.
 */
export async function courseDay(owner: Caller, team: readonly Caller[], workspaceId: string) {
  const base = `/workspaces/${workspaceId}`;
  const course = await owner.call<Course>('GET', `${base}/course`);
  if (!course.on) return null;
  let agreed = 0;
  if (course.charterDocumentId) {
    const path = `${base}/documents/${course.charterDocumentId}/charter`;
    for (const person of team) {
      const state = await person.call<CharterState>('GET', path);
      if (!state.charter || !state.mayAgree) continue;
      const mine = state.charter.people.find((p) => p.userId === person.userId);
      if (mine?.agreedVersion === state.charter.version) continue;
      await person.call('POST', `${path}/agree`, { version: state.charter.version });
      agreed += 1;
    }
  }
  const guest = course.guests[0];
  const observing = course.observers.length === 0 && guest !== undefined;
  if (observing) {
    await owner.call('PUT', `${base}/course/observers/${guest.userId}`, { observer: true });
  }
  return { agreed, observer: observing ? 1 : 0 };
}
