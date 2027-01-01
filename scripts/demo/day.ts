/**
 * A full working day for the local demo, in one run: `bun run demo:day`
 * against a running development stack, a few minutes, then it stops.
 *
 * The owner (rohit@robis.test) and the seeded teammates sign in with the
 * demo password, and the two agents, Scout and Sapha, are brought with
 * fresh tokens, revoked at the end. Then, in every workspace the owner is
 * in: teammates fill in their profiles and post a story, a cycle runs on
 * the main board and a release is planned, two people write in a document
 * at once, and a burst of the same actions demo:life does (chat, posts,
 * comments, reactions, Spaces, moving and filing issues), all through the
 * API. Then the day turns to the owner: issues given to them with due days
 * from overdue to later this week, teammates naming them so the inbox has
 * unread mentions, and today's meetings. Then decisions, where a seeded
 * workspace has none yet (day-decisions.ts). Then a board's working day in
 * its own workspace, Robis board (day-board.ts): seats, committees,
 * registers, a last meeting minuted, the next one with its agenda and
 * papers, written resolutions and surveys. The everyday burst leaves that
 * workspace alone.
 *
 * Last, and development only: what the burst made is moved back over the
 * past two weeks in the local database (day-history.ts), so the home's
 * activity river has a shape. The owner's things stay on today.
 *
 * Safe to run again: each run adds another day's worth. Local only: the
 * runner refuses any address that is not this machine, and the demo
 * password is refused outside development anyway.
 */

import type { World } from './actions.ts';
import { type Actor, type Stack, signIn } from './client.ts';
import {
  act,
  actAs,
  bringAgents,
  type Log,
  type Outcome,
  PEOPLE,
  refuseRemote,
  revokeAgents,
  roleIn,
  type Signed,
  someoneWhoMay,
} from './crew.ts';
import { boardDay } from './day-board.ts';
import { isBoardWorkspace } from './day-board-plan.ts';
import { localDay } from './day-dates.ts';
import { decisionSetFor, makeDecisions } from './day-decisions.ts';
import { databaseNow, spreadHistory } from './day-history.ts';
import { assignToOwner, meetToday, mentionOwner, type Owner } from './day-owner.ts';
import {
  attempt,
  breathe,
  isOpen,
  issuesOf,
  type Place,
  type Teammate,
  worker,
} from './day-place.ts';
import { type SetUp, setUp } from './day-setup.ts';
import { answerThreads } from './day-spaces.ts';
import type { Action } from './plan.ts';

const stack: Stack = {
  web: process.env.DAY_WEB_URL ?? 'http://127.0.0.1:3000',
  origin: process.env.DAY_WEB_ORIGIN ?? 'http://localhost:3000',
};
const OWNER = { email: 'rohit@robis.test', name: 'Rohit' };
/** The seeded workspaces: the only ones whose history is moved. */
const SEEDED = new Set(['engineering', 'design', 'launch']);
/** After a refusal for too many requests, a short rest. */
const REST_AFTER_LIMIT_MS = 15_000;
/** How many actions each workspace's burst picks at random, besides its opening and closing rounds. */
const BURST_MIN = 25;
const BURST_MAX = 45;
/** Each burst opens with these, so there is something to react to, answer and move. */
const OPENING: readonly Action[] = ['post', 'ask', 'chat', 'post', 'issueComment', 'move', 'ask'];
/** And closes with a round on the boards, the work the home's activity river counts. */
const REVIEW_ROUND: readonly Action[] = [
  'issueComment',
  'issueComment',
  'move',
  'issueComment',
  'issueComment',
  'move',
  'issueComment',
  'file',
  'issueComment',
  'issueComment',
  'move',
  'issueComment',
];

const log: Log = (line) =>
  process.stdout.write(`${new Date().toISOString().slice(11, 19)} ${line}\n`);

type Workspace = { id: string; slug: string; name: string };
type Person = Signed & { email: string };

/** The owner, signed in, with their @handle. */
async function signInOwner(): Promise<Owner> {
  const owner = await signIn(stack, OWNER.email, OWNER.name);
  const { user } = await owner.call<{ user: { username: string } }>('GET', '/auth/me');
  return { ...owner, username: user.username };
}

/** The teammates who are members of this workspace, each with their role here. */
async function teammatesIn(signed: readonly Person[], workspaceId: string) {
  const found = await Promise.all(
    signed.map(async (person) => {
      const role = await roleIn(person, workspaceId).catch(() => null);
      return role ? { ...person, role } : null;
    }),
  );
  return found.filter((person): person is Teammate => person !== null);
}

/** A workspace ready to work in: its teammates, and agents brought by an admin there. */
async function placeFor(owner: Owner, signed: readonly Person[], workspace: Workspace) {
  const people = await teammatesIn(signed, workspace.id);
  const admin = people.find((p) => p.role === 'ADMIN') ?? owner;
  const agents = await attempt(
    `agents in ${workspace.name}`,
    () => bringAgents(stack, admin, workspace.id, 'demo:day', log),
    [],
    log,
  );
  const world: World = { workspaceId: workspace.id, random: Math.random, recent: [] };
  return { workspaceId: workspace.id, name: workspace.name, world, people, agents, admin };
}

type Tally = Record<string, number>;
const count = (tally: Tally, key: string, by = 1) => {
  tally[key] = (tally[key] ?? 0) + by;
};

/** `planned`, or what someone's role picks next when nothing is planned, done by someone who may. */
async function pickAndDo(place: Place, actors: readonly Actor[], planned: Action | null) {
  if (!planned) {
    const open = (await issuesOf(actors[0]!, place.world).catch(() => [])).filter(isOpen);
    return act(actors, place.world, open.length, log);
  }
  const actor = someoneWhoMay(actors, planned, place.world);
  const outcome: Outcome = actor ? await actAs(actor, planned, place.world, log) : 'idle';
  return { action: planned, outcome };
}

/** A burst of everyday activity in one workspace, by its teammates and agents, counted. */
async function burst(place: Place, tally: Tally) {
  const actors: Actor[] = [...place.people, ...place.agents.map((held) => held.actor)];
  if (actors.length === 0) return;
  const picked = BURST_MIN + Math.floor(place.world.random() * (BURST_MAX - BURST_MIN + 1));
  const plan = [...OPENING, ...Array<null>(picked).fill(null), ...REVIEW_ROUND];
  log(`${place.name}: a burst of ${plan.length} actions`);
  for (const planned of plan) {
    const { action, outcome } = await pickAndDo(place, actors, planned);
    if (outcome === 'done' && action) count(tally, action);
    if (outcome === 'limited') await Bun.sleep(REST_AFTER_LIMIT_MS);
    await breathe(place.world.random);
  }
}

const sumSetUp = (all: readonly SetUp[]) =>
  all.reduce<Tally>((sum, one) => {
    for (const [key, n] of Object.entries(one)) count(sum, key, n);
    return sum;
  }, {});

/** Setup and the burst in every workspace: the window whose rows are later moved into the past. */
async function busyDay(places: readonly Place[]) {
  const setUps: SetUp[] = [];
  const actions: Tally = {};
  for (const place of places) {
    setUps.push(await setUp(stack, place, log));
    await burst(place, actions);
    count(actions, 'spaceReplies', await answerThreads(place, log));
  }
  return { setUp: sumSetUp(setUps), actions };
}

/** The owner's part of the day: issues given, mentions and meetings, all today. */
async function ownersDay(places: readonly Place[], owner: Owner) {
  const given = await assignToOwner(places, owner, log);
  let mentions = 0;
  for (const place of places) {
    const theirs = given.filter((g) => g.place === place).map((g) => g.issue);
    mentions += await mentionOwner(place, owner, theirs, log);
  }
  const meetings = await meetToday(places, owner, log);
  return { assigned: given.length, mentions, meetings };
}

/** Decisions in each seeded workspace that has none yet (day-decisions.ts). */
async function decisionsIn(
  places: readonly Place[],
  owner: Owner,
  workspaces: readonly Workspace[],
) {
  const today = localDay(new Date());
  const made: Tally = {};
  for (const place of places) {
    const slug = workspaces.find((w) => w.id === place.workspaceId)?.slug ?? '';
    const set = decisionSetFor(slug);
    if (!set) continue;
    const writer = worker(place) ?? owner;
    const step = () => makeDecisions(owner, writer, place.workspaceId, set, today);
    const n = await attempt(`decisions in ${place.name}`, step, 0, log);
    if (n > 0) log(`${owner.name} recorded ${n} decisions in ${place.name}`);
    count(made, 'decisions', n);
  }
  return made;
}

function summarise(parts: Record<string, Tally | number>) {
  log('demo:day made:');
  for (const [part, value] of Object.entries(parts)) {
    const said =
      typeof value === 'number'
        ? String(value)
        : Object.entries(value)
            .map(([key, n]) => `${key} ${n}`)
            .join(', ') || 'nothing';
    process.stdout.write(`  ${part}: ${said}\n`);
  }
}

async function main() {
  refuseRemote(stack, 'demo:day', false);
  log(`demo:day against ${stack.web}`);
  const owner = await signInOwner();
  const signed = await Promise.all(
    PEOPLE.map(async (p) => ({ ...(await signIn(stack, p.email, p.name)), email: p.email })),
  );
  const { workspaces: all } = await owner.call<{ workspaces: Workspace[] }>('GET', '/workspaces');
  // The board's workspace has a day of its own (day-board.ts), not the everyday burst.
  const workspaces = all.filter((w) => !isBoardWorkspace(w));
  const places = await Promise.all(workspaces.map((w) => placeFor(owner, signed, w)));
  log(`signed in: ${owner.name} and ${signed.map((p) => p.name).join(', ')}`);
  log(`workspaces: ${workspaces.map((w) => w.name).join(', ')}`);
  try {
    const from = await databaseNow();
    const day = await busyDay(places);
    const to = await databaseNow();
    log(`the burst's window: ${from} to ${to}`);
    const theirs = await ownersDay(places, owner);
    const decided = await decisionsIn(places, owner, workspaces);
    const board = await attempt(
      'board: the board’s working day',
      () => boardDay(stack, owner, signed, log),
      {},
      log,
    );
    const seeded = workspaces.filter((w) => SEEDED.has(w.slug)).map((w) => w.id);
    const history = await attempt(
      'moving the burst into the past two weeks',
      () => spreadHistory(seeded, from, to, Math.random),
      {},
      log,
    );
    summarise({
      ...day,
      ...theirs,
      decided,
      board,
      'moved into the past two weeks': history,
    });
  } finally {
    await Promise.all(places.map((p) => revokeAgents(p.admin, p.workspaceId, p.agents)));
    log('agents’ tokens revoked');
  }
}

await main();
