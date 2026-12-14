/**
 * One workspace as demo:day works in it: who is there and in what role,
 * the agents brought for the run, and the few helpers every step shares.
 */

import { boardOf, type Issue, type World } from './actions.ts';
import { type Actor, RefusedError } from './client.ts';
import type { Held, Log, Signed } from './crew.ts';
import { type ActorRole, pickOne } from './plan.ts';

/** A teammate signed in, with their role in this workspace. */
export type Teammate = Signed & { role: ActorRole; email: string };

export type Place = {
  workspaceId: string;
  name: string;
  world: World;
  /** The seeded teammates who are members here. */
  people: Teammate[];
  agents: Held[];
  /** Who brought the agents, and revokes their tokens at the end. */
  admin: Signed;
};

/** An issue as the board lists it, with the fields demo:day plans by. */
export type BoardIssue = Issue & {
  projectId: string;
  assigneeId: string | null;
  dueOn: string | null;
  cycleId: string | null;
  releaseId: string | null;
  triageEnteredAt: string | null;
};

const OPEN = new Set(['TODO', 'IN_PROGRESS', 'IN_REVIEW']);

/** Every issue on the workspace's boards, triage left out. */
export async function issuesOf(actor: Actor, world: World): Promise<BoardIssue[]> {
  return (await boardOf<BoardIssue>(actor, world)).flatMap(({ issues }) =>
    issues.filter((issue) => !issue.triageEnteredAt),
  );
}

export const isOpen = (issue: { status: string }) => OPEN.has(issue.status);

/** A teammate here who may plan and change work: anyone but a guest. */
export function worker(place: Place): Teammate | null {
  return pickOne(
    place.people.filter((person) => person.role !== 'GUEST'),
    place.world.random,
  );
}

/** `items` in a random order, the original left as it was. */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  return items
    .map((item) => ({ item, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item);
}

/** After a refusal for too many requests, a short rest before trying again. */
const REST_AFTER_LIMIT_MS = 15_000;
const TRIES = 3;

/** `step`, tried again after a rest when refused for too many requests. */
export async function patiently<T>(step: () => Promise<T>, log: Log): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await step();
    } catch (error) {
      if (!(error instanceof RefusedError && error.status === 429) || attempt >= TRIES) {
        throw error;
      }
      log(`too many requests: resting ${REST_AFTER_LIMIT_MS / 1000}s`);
      await Bun.sleep(REST_AFTER_LIMIT_MS);
    }
  }
}

/** A step that may fail without stopping the run: logged, and `fallback` returned. */
export async function attempt<T>(
  what: string,
  step: () => Promise<T>,
  fallback: T,
  log: Log,
): Promise<T> {
  try {
    return await patiently(step, log);
  } catch (error) {
    log(`${what} did not happen: ${error instanceof Error ? error.message : error}`);
    return fallback;
  }
}

/** A short pause between calls, so the stack is not hammered. */
export const breathe = (random: () => number) => Bun.sleep(150 + Math.floor(random() * 350));
