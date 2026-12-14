/**
 * What demo:day makes sure each workspace has before the day's activity:
 * teammates' profiles, a story or two, a cycle running on the main board
 * with most of its open work in it, a release being planned, and documents
 * written in, two people at once.
 */

import type { Stack } from './client.ts';
import type { Log } from './crew.ts';
import { PROFILES, STORIES } from './day-content.ts';
import { localDay } from './day-dates.ts';
import {
  attempt,
  type BoardIssue,
  breathe,
  isOpen,
  issuesOf,
  type Place,
  shuffled,
  worker,
} from './day-place.ts';
import { pickOne } from './plan.ts';
import { agentWriter, personWriter, writeTogether } from './write-together.ts';

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
/** A cycle runs two weeks: it began a week ago and ends in six days. */
const CYCLE_FROM = -7;
const CYCLE_TO = 6;
/** Most of the board's open work goes in the cycle, and a few done ones show progress. */
const CYCLE_SHARE = 0.8;
const CYCLE_DONE = 3;
/** The release is aimed at ten days from now, with a handful of issues. */
const RELEASE_IN_DAYS = 10;
const RELEASE_ISSUES = 4;
const STORIES_PER_PLACE = 2;

const base = (place: Place) => `/workspaces/${place.workspaceId}`;

/** Every teammate here says who they are; the same words each run. */
async function profiles(place: Place, log: Log): Promise<number> {
  let done = 0;
  for (const person of place.people) {
    const words = PROFILES[person.email];
    if (!words) continue;
    const ok = await attempt(
      `${person.name}'s profile`,
      async () => {
        await person.call('PATCH', `${base(place)}/people/me`, words);
        return true;
      },
      false,
      log,
    );
    if (ok) done += 1;
  }
  return done;
}

/** A story or two from teammates, seen for a day. */
async function stories(place: Place, log: Log): Promise<number> {
  let done = 0;
  // A guest may not post a story.
  const tellers = place.people.filter((person) => person.role !== 'GUEST');
  for (const person of shuffled(tellers, place.world.random).slice(0, STORIES_PER_PLACE)) {
    const story = pickOne(STORIES, place.world.random)!;
    const ok = await attempt(
      `${person.name}'s story`,
      async () => {
        await person.call('POST', `${base(place)}/stories`, story);
        return true;
      },
      false,
      log,
    );
    if (ok) done += 1;
  }
  return done;
}

type Cycle = { id: string; name: string; startsOn: string; endsOn: string };

/** The main board's cycle running today, made when there is none. */
async function currentCycle(place: Place, projectId: string, log: Log) {
  const planner = worker(place);
  if (!planner) return null;
  const path = `${base(place)}/projects/${projectId}/cycles`;
  const { cycles } = await planner.call<{ cycles: Cycle[] }>('GET', path);
  const today = localDay(new Date());
  const running = cycles.find((c) => c.startsOn <= today && today <= c.endsOn);
  if (running) return { cycle: running, made: false };
  const { cycle } = await planner.call<{ cycle: Cycle }>('POST', path, {
    name: `Cycle ${cycles.length + 1}`,
    startsOn: localDay(new Date(), CYCLE_FROM),
    endsOn: localDay(new Date(), CYCLE_TO),
    timeZone: TIME_ZONE,
  });
  log(`${planner.name} planned ${cycle.name} in ${place.name}`);
  return { cycle, made: true };
}

/** Put `issues` in, one PATCH each, as someone who may plan. */
async function planInto(place: Place, issues: readonly BoardIssue[], field: string, id: string) {
  let done = 0;
  for (const issue of issues) {
    const planner = worker(place);
    if (!planner) break;
    await planner.call('PATCH', `${base(place)}/issues/${issue.id}`, { [field]: id });
    done += 1;
    await breathe(place.world.random);
  }
  return done;
}

/** A cycle on the main board, holding most of its open work and a few done issues. */
async function cycle(place: Place, log: Log) {
  const someone = worker(place);
  if (!someone) return { made: 0, planned: 0 };
  const issues = await issuesOf(someone, place.world);
  const mainBoard = issues[0]?.projectId;
  if (!mainBoard) return { made: 0, planned: 0 };
  const found = await currentCycle(place, mainBoard, log);
  if (!found) return { made: 0, planned: 0 };
  const free = issues.filter((i) => i.projectId === mainBoard && !i.cycleId);
  const open = shuffled(free.filter(isOpen), place.world.random);
  const chosen = [
    ...open.slice(0, Math.ceil(open.length * CYCLE_SHARE)),
    ...free.filter((i) => i.status === 'DONE').slice(0, CYCLE_DONE),
  ];
  const planned = await planInto(place, chosen, 'cycleId', found.cycle.id);
  return { made: found.made ? 1 : 0, planned };
}

type Release = { id: string; name: string; shippedAt: string | null };

/** A release still to ship, made when there is none, with a handful of issues in it. */
async function release(place: Place, log: Log) {
  const planner = worker(place);
  if (!planner) return { made: 0, planned: 0 };
  const path = `${base(place)}/releases`;
  const { releases } = await planner.call<{ releases: Release[] }>('GET', path);
  let target = releases.find((r) => !r.shippedAt);
  const made = !target;
  if (!target) {
    ({ release: target } = await planner.call<{ release: Release }>('POST', path, {
      name: `${place.name} ${releases.length + 1}.0`,
      targetOn: localDay(new Date(), RELEASE_IN_DAYS),
      timeZone: TIME_ZONE,
    }));
    log(`${planner.name} planned the release ${target.name} in ${place.name}`);
  }
  const free = (await issuesOf(planner, place.world)).filter(
    (i) => !i.releaseId && i.status !== 'CANCELED',
  );
  const chosen = shuffled(free, place.world.random).slice(0, RELEASE_ISSUES);
  const planned = await planInto(place, chosen, 'releaseId', target.id);
  return { made: made ? 1 : 0, planned };
}

/** Two of the people (or one and Sapha) write in a sample document together. */
async function documents(stack: Stack, place: Place, log: Log): Promise<number> {
  const writers = [
    ...place.people.filter((p) => p.role !== 'GUEST').map((p) => personWriter(stack, p)),
    ...place.agents.filter((a) => a.writes).map((a) => agentWriter(a.actor, a.secret)),
  ];
  const said = await writeTogether(
    stack,
    writers,
    place.workspaceId,
    place.world.random,
    place.world.recent,
  );
  if (said) log(said);
  return said ? 1 : 0;
}

export type SetUp = {
  profiles: number;
  stories: number;
  cycles: number;
  inCycles: number;
  releases: number;
  inReleases: number;
  documents: number;
};

/** Everything a workspace should have before the day starts, each part allowed to fail alone. */
export async function setUp(stack: Stack, place: Place, log: Log): Promise<SetUp> {
  const none = { made: 0, planned: 0 };
  const planned = await attempt(`a cycle in ${place.name}`, () => cycle(place, log), none, log);
  const aimed = await attempt(`a release in ${place.name}`, () => release(place, log), none, log);
  return {
    profiles: await profiles(place, log),
    stories: await stories(place, log),
    cycles: planned.made,
    inCycles: planned.planned,
    releases: aimed.made,
    inReleases: aimed.planned,
    documents: await attempt(
      `writing in ${place.name}`,
      () => documents(stack, place, log),
      0,
      log,
    ),
  };
}
