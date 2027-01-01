/**
 * A board's working day in demo:day, all through the API as the demo
 * people: a workspace for the board of the company ("Robis board"), the
 * owner its owner and the three teammates members, in organization mode
 * from the board of directors template. Seats held with terms begun
 * months ago, one voting seat vacant; proxies allowed and seven days of
 * notice asked; committees, papers, a last meeting with motions decided,
 * minutes drafted and actions, and a meeting later today (or tomorrow
 * morning) with a full agenda, papers, answers and a proxy; registers of
 * interests, risks, skills and delegations, a dues period, written
 * resolutions and surveys.
 *
 * Safe to run again: whatever exists is found and kept, and a new board
 * meeting is called only when none is on today or tomorrow. What belongs
 * to earlier days is moved there in the local database
 * (day-board-history.ts). Every step may fail alone, logged as
 * `board: ... did not happen`.
 */

import { RefusedError, type Stack } from './client.ts';
import type { Log, Signed } from './crew.ts';
import { BOARD_DOCUMENTS, BOARD_PROJECT } from './day-board-content.ts';
import { holdLastMeeting, holdNextMeeting, meetAsCommittee } from './day-board-meetings.ts';
import {
  BOARD_WORKSPACE,
  type Cast,
  isBoardWorkspace,
  type SeatRow,
  TEAMMATE_EMAILS,
  TERMS_BEGAN_DAYS_AGO,
  termsToStart,
  VACANT_SEAT,
} from './day-board-plan.ts';
import { keepRegisters } from './day-board-registers.ts';
import { type BoardRoom, base, boardStep, idsOf } from './day-board-room.ts';
import { askSurveys, passResolutions } from './day-board-votes.ts';
import { localDay } from './day-dates.ts';
import { personWriter, writeOpening } from './write-together.ts';

type Workspace = { id: string; name: string; slug: string };
type Made = Record<string, number>;

/** Seven days of notice, as many boards’ rules ask. */
const NOTICE_DAYS = 7;
const TEMPLATE = 'student_government';
const CONFLICT = 409;

/** The board's workspace: found, or made as a board of directors. */
async function boardWorkspace(owner: Signed, log: Log): Promise<Workspace> {
  const { workspaces } = await owner.call<{ workspaces: Workspace[] }>('GET', '/workspaces');
  const found = workspaces.find(isBoardWorkspace);
  if (found) {
    // On, with the template: adds only what is missing, so running again adds nothing.
    await owner.call('PUT', `/workspaces/${found.id}/organization`, {
      on: true,
      template: TEMPLATE,
    });
    return found;
  }
  const make = (slug?: string) =>
    owner.call<{ workspace: Workspace }>('POST', '/workspaces', {
      name: BOARD_WORKSPACE.name,
      ...(slug ? { slug } : {}),
      organization: { template: TEMPLATE },
    });
  // Its address taken by someone else's workspace: made with one of its own.
  const { workspace } = await make(BOARD_WORKSPACE.slug).catch((error: unknown) => {
    if (error instanceof RefusedError && error.status === CONFLICT) return make();
    throw error;
  });
  log(`${owner.name} made the workspace ${workspace.name}, a board of directors`);
  return workspace;
}

/** A teammate in the board's workspace: invited by their @handle, and accepting. */
async function join(owner: Signed, person: Signed, workspaceId: string): Promise<boolean> {
  const { user } = await person.call<{ user: { username: string } }>('GET', '/auth/me');
  // Already invited on an earlier run that stopped short: that invitation is answered below.
  await owner
    .call('POST', `/workspaces/${workspaceId}/members`, { username: user.username, role: 'MEMBER' })
    .catch((error: unknown) => {
      if (!(error instanceof RefusedError && error.status === CONFLICT)) throw error;
    });
  const { invitations } = await person.call<{
    invitations: { id: string; workspace: { id: string } }[];
  }>('GET', '/invitations');
  const invitation = invitations.find((i) => i.workspace.id === workspaceId);
  if (!invitation) throw new Error(`no invitation reached ${person.name}`);
  await person.call('POST', `/invitations/${invitation.id}/accept`);
  return true;
}

/** Every teammate a member of the board's workspace; those already there are left. */
async function joinTeammates(room: BoardRoom): Promise<number> {
  const owner = room.people.owner;
  const { members } = await owner.call<{ members: { userId: string }[] }>(
    'GET',
    `${base(room)}/members`,
  );
  let joined = 0;
  for (const who of Object.keys(TEAMMATE_EMAILS) as Exclude<Cast, 'owner'>[]) {
    const person = room.people[who];
    if (members.some((m) => m.userId === person.userId)) continue;
    const ok = await boardStep(
      room,
      `${person.name} joining`,
      () => join(owner, person, room.workspaceId),
      false,
    );
    if (ok) joined += 1;
  }
  if (joined > 0) room.log(`${joined} teammates joined ${BOARD_WORKSPACE.name}`);
  return joined;
}

/** Proxies allowed and a week's notice asked, as the board's rules say. */
async function boardRules(room: BoardRoom): Promise<number> {
  const owner = room.people.owner;
  await owner.call('PUT', `${base(room)}/organization/proxies`, { allow: true });
  await owner.call('PUT', `${base(room)}/organization/meeting-notice`, { days: NOTICE_DAYS });
  return 1;
}

const listSeats = async (room: BoardRoom) =>
  (await room.people.owner.call<{ seats: SeatRow[] }>('GET', `${base(room)}/seats`)).seats;

/** The vacant voting seat added, and every planned holder given their seat from months ago. */
async function fillSeats(room: BoardRoom): Promise<{ terms: number; seats: SeatRow[] }> {
  const owner = room.people.owner;
  let seats = await listSeats(room);
  if (!seats.some((s) => s.archivedAt === null && s.name === VACANT_SEAT.name)) {
    await owner.call('POST', `${base(room)}/seats`, VACANT_SEAT);
    seats = await listSeats(room);
  }
  const startsOn = localDay(new Date(), -TERMS_BEGAN_DAYS_AGO);
  let terms = 0;
  for (const term of termsToStart(seats, idsOf(room))) {
    const ok = await boardStep(
      room,
      `a term on ${term.seatName}`,
      async () => {
        await owner.call('POST', `${base(room)}/seats/${term.seatId}/terms`, {
          userId: term.userId,
          startsOn,
        });
        return true;
      },
      false,
    );
    if (ok) terms += 1;
  }
  if (terms > 0) room.log(`${terms} seats of ${BOARD_WORKSPACE.name} given to their holders`);
  return { terms, seats: await listSeats(room) };
}

/** The board's papers, each written by its author, made when missing. */
async function papers(room: BoardRoom): Promise<Map<string, string>> {
  const { documents } = await room.people.owner.call<{
    documents: { id: string; title: string }[];
  }>('GET', `${base(room)}/documents`);
  const found = new Map(documents.map((d) => [d.title, d.id]));
  for (const paper of BOARD_DOCUMENTS) {
    if (found.has(paper.title)) continue;
    const writer = room.people[paper.writer];
    await boardStep(
      room,
      `the paper ${paper.title}`,
      async () => {
        const { document } = await writer.call<{ document: { id: string } }>(
          'POST',
          `${base(room)}/documents`,
          { title: paper.title },
        );
        found.set(paper.title, document.id);
        await writeOpening(
          room.stack,
          personWriter(room.stack, writer),
          room.workspaceId,
          document.id,
          paper.text,
        );
        room.log(`${writer.name} wrote ${paper.title}`);
      },
      undefined,
    );
  }
  return found;
}

/** The board's own board of actions, made when missing. */
async function actionsBoard(room: BoardRoom): Promise<string> {
  const owner = room.people.owner;
  const { projects } = await owner.call<{ projects: { id: string; key: string }[] }>(
    'GET',
    `${base(room)}/projects`,
  );
  const found = projects.find((p) => p.key === BOARD_PROJECT.key);
  if (found) return found.id;
  const { project } = await owner.call<{ project: { id: string } }>(
    'POST',
    `${base(room)}/projects`,
    BOARD_PROJECT,
  );
  return project.id;
}

/** The room the rest of the day works in, once the workspace, its people and seats are there. */
async function openRoom(stack: Stack, people: Readonly<Record<Cast, Signed>>, log: Log) {
  const workspace = await boardWorkspace(people.owner, log);
  const bare: BoardRoom = {
    stack,
    workspaceId: workspace.id,
    people,
    log,
    documents: new Map(),
    seats: new Map(),
  };
  const joined = await joinTeammates(bare);
  const rules = await boardStep(bare, 'proxies and notice', () => boardRules(bare), 0);
  const filled = await boardStep(bare, 'seats', () => fillSeats(bare), { terms: 0, seats: [] });
  const documents = await boardStep(bare, 'papers', () => papers(bare), new Map<string, string>());
  const seats = new Map(
    filled.seats
      .filter((s) => s.archivedAt === null)
      .map((s) => [s.name.toLowerCase(), { id: s.id, voting: s.voting }]),
  );
  const room: BoardRoom = { ...bare, documents, seats };
  return { room, made: { joined, rules, terms: filled.terms, papers: documents.size } };
}

/** Who is who on the board, from those signed in; throws when a teammate is missing. */
function castOf(owner: Signed, signed: readonly (Signed & { email: string })[]) {
  const find = (email: string) => {
    const person = signed.find((p) => p.email === email);
    if (!person) throw new Error(`${email} is not signed in`);
    return person;
  };
  return {
    owner,
    alex: find(TEAMMATE_EMAILS.alex),
    john: find(TEAMMATE_EMAILS.john),
    mia: find(TEAMMATE_EMAILS.mia),
  };
}

/** The board's working day, each part on its own: what was made, counted. */
export async function boardDay(
  stack: Stack,
  owner: Signed,
  signed: readonly (Signed & { email: string })[],
  log: Log,
): Promise<Made> {
  const { room, made } = await openRoom(stack, castOf(owner, signed), log);
  const projectId = await boardStep(
    room,
    'the Board actions board',
    () => actionsBoard(room),
    null,
  );
  const registers = await keepRegisters(room, projectId);
  const last = await boardStep(room, 'the last meeting', () => holdLastMeeting(room, projectId), 0);
  const next = await boardStep(room, 'the next meeting', () => holdNextMeeting(room), 0);
  const committee = await boardStep(room, 'the committee meeting', () => meetAsCommittee(room), 0);
  const resolutions = await boardStep(room, 'written resolutions', () => passResolutions(room), {
    resolutionsPassed: 0,
    resolutionsOpen: 0,
  });
  const surveys = await boardStep(room, 'surveys', () => askSurveys(room), {
    selfEvaluations: 0,
    meetingReviews: 0,
  });
  return {
    ...made,
    ...registers,
    lastMeeting: last,
    nextMeeting: next,
    committeeMeeting: committee,
    ...resolutions,
    ...surveys,
  };
}
