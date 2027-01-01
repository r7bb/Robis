/**
 * The board's meetings in demo:day (day-board.ts): the last one, about
 * four weeks ago, with its motions moved, seconded and voted on by roll
 * call, an interest declared, notes with actions made into issues, and
 * minutes drafted and submitted; the next one, later today or tomorrow
 * morning, with its agenda, papers, answers and a proxy; and the Audit
 * and risk committee's next meeting. Mia, the company secretary, calls
 * the board's meetings; the owner, an owner of the workspace, chairs.
 */

import {
  type ActionPlan,
  type AgendaPlan,
  AUDIT_COMMITTEE,
  BOARD_MEETING_MINUTES,
  BOARD_MEETING_TITLE,
  COMMITTEE_MEETING,
  CYBER_PAPER,
  LAST_ACTIONS,
  LAST_AGENDA,
  LAST_MOTIONS,
  LAST_NOTES_OPENING,
  type MotionPlan,
  NEXT_AGENDA,
  NEXT_PAPERS,
  PAPERS_READ,
  PROXY_INSTRUCTIONS,
} from './day-board-content.ts';
import { backdateLastCall, backdateLastMeeting, backdateNextNotice } from './day-board-history.ts';
import {
  type Cast,
  committeeMeetingStart,
  lastMeetingStart,
  nextMeetingStart,
  SEAT_PLAN,
} from './day-board-plan.ts';
import { type BoardRoom, base, boardStep, documentId, idOf, idsOf } from './day-board-room.ts';
import { localDay, localMidnight } from './day-dates.ts';

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const EVERYONE: readonly Cast[] = ['owner', 'alex', 'john', 'mia'];

type Meeting = {
  id: string;
  title: string;
  startsAt: string;
  canceledAt: string | null;
  committeeId: string | null;
};

const meetingsOf = async (room: BoardRoom, scope: 'upcoming' | 'past') =>
  (
    await room.people.owner.call<{ meetings: Meeting[] }>(
      'GET',
      `${base(room)}/meetings?scope=${scope}`,
    )
  ).meetings.filter((m) => !m.canceledAt);

/** The voting seat someone holds, by the plan; null for someone with none. */
export function votingSeatOf(room: BoardRoom, who: Cast): string | null {
  for (const { seat, holder } of SEAT_PLAN) {
    const found = room.seats.get(seat.toLowerCase());
    if (holder === who && found?.voting) return found.id;
  }
  return null;
}

/** A board meeting, called by Mia with everyone asked. */
async function call(room: BoardRoom, startsAt: Date): Promise<string> {
  const { meeting } = await room.people.mia.call<{ meeting: { id: string } }>(
    'POST',
    `${base(room)}/meetings`,
    {
      title: BOARD_MEETING_TITLE,
      startsAt: startsAt.toISOString(),
      durationMinutes: BOARD_MEETING_MINUTES,
      attendeeIds: EVERYONE.map((who) => idOf(room, who)),
      timeZone: TIME_ZONE,
    },
  );
  return meeting.id;
}

const answer = (room: BoardRoom, meetingId: string, who: Cast, response: 'yes' | 'no') =>
  room.people[who].call('POST', `${base(room)}/meetings/${meetingId}/response`, { response });

/** The agenda set by Mia, each item with its presenter and paper where it has one. */
async function setAgenda(room: BoardRoom, meetingId: string, plan: readonly AgendaPlan[]) {
  const items = plan.map((item) => ({
    title: item.title,
    purpose: item.purpose,
    minutes: item.minutes,
    presenterId: item.presenter ? idOf(room, item.presenter) : null,
    documentId: item.paper ? documentId(room, item.paper) : null,
    notes: item.notes ?? null,
    consent: item.consent ?? false,
    closed: item.closed ?? false,
  }));
  await room.people.mia.call('PUT', `${base(room)}/meetings/${meetingId}/agenda`, { items });
}

async function setPapers(room: BoardRoom, meetingId: string, titles: readonly string[]) {
  const documentIds = titles.flatMap((title) => documentId(room, title) ?? []);
  await room.people.mia.call('PUT', `${base(room)}/meetings/${meetingId}/papers`, { documentIds });
}

type MotionsBoard = { motions: { id: string; text: string }[] };

/** One motion at the last meeting: moved, seconded, debated, any interest declared, voted on by roll call and closed. */
async function decide(room: BoardRoom, meetingId: string, plan: MotionPlan) {
  const path = base(room);
  const chair = room.people.owner;
  const { motions } = await room.people[plan.mover].call<MotionsBoard>(
    'POST',
    `${path}/meetings/${meetingId}/motions`,
    { text: plan.text, seatId: votingSeatOf(room, plan.mover) ?? undefined },
  );
  const motion = motions.find((m) => m.text === plan.text);
  if (!motion) throw new Error(`the motion "${plan.text}" was not on the meeting`);
  const at = `${path}/motions/${motion.id}`;
  await room.people[plan.seconder].call('POST', `${at}/second`, {
    seatId: votingSeatOf(room, plan.seconder) ?? undefined,
  });
  await chair.call('POST', `${at}/debate`);
  if (plan.declares) {
    await room.people[plan.declares.who].call('POST', `${at}/interests`, {
      seatId: votingSeatOf(room, plan.declares.who) ?? undefined,
      note: plan.declares.note,
    });
  }
  await chair.call('POST', `${at}/vote`, { method: 'roll_call' });
  for (const [who, vote] of Object.entries(plan.votes) as [Cast, string][]) {
    await room.people[who].call('POST', `${at}/votes`, {
      seatId: votingSeatOf(room, who) ?? undefined,
      vote,
    });
  }
  await chair.call('POST', `${at}/close`, {});
}

/** An action from the meeting, made an issue on the Board actions board. */
async function fileAction(room: BoardRoom, projectId: string, action: ActionPlan) {
  const { issue } = await room.people.mia.call<{ issue: { id: string; key: string } }>(
    'POST',
    `${base(room)}/projects/${projectId}/issues`,
    {
      title: action.title,
      assigneeId: idOf(room, action.assignee),
      status: action.status,
      priority: 'MEDIUM',
      dueOn: action.dueInDays === null ? null : localDay(new Date(), action.dueInDays),
    },
  );
  return issue;
}

/** The notes, with each action ticked and carrying its issue's key, as Make an issue leaves it. */
async function writeNotes(
  room: BoardRoom,
  meetingId: string,
  filed: readonly { title: string; key: string }[],
) {
  const lines = filed.map((f) => `- [x] ${f.title} (${f.key})`);
  await room.people.mia.call('PUT', `${base(room)}/meetings/${meetingId}/notes`, {
    notes: [LAST_NOTES_OPENING, ...lines].join('\n'),
    basedOn: null,
  });
}

/** Minutes drafted from the record and submitted for approval at the next meeting. */
async function minute(room: BoardRoom, meetingId: string) {
  const { minutes } = await room.people.mia.call<{ minutes: { id: string } | null }>(
    'POST',
    `${base(room)}/meetings/${meetingId}/minutes`,
  );
  if (!minutes) throw new Error('no minutes came back from the draft');
  await room.people.mia.call('POST', `${base(room)}/minutes/${minutes.id}/submit`);
}

/** Everyone there, marked present by the chair. */
async function markPresent(room: BoardRoom, meetingId: string) {
  for (const who of EVERYONE) {
    await room.people.owner.call('PUT', `${base(room)}/meetings/${meetingId}/attendance`, {
      userId: idOf(room, who),
      present: true,
    });
  }
}

/** The actions, filed as issues, and the notes that list them; the ids of the issues. */
async function actionsAndNotes(room: BoardRoom, meetingId: string, projectId: string | null) {
  const filed: { id: string; title: string; key: string }[] = [];
  if (projectId) {
    for (const action of LAST_ACTIONS) {
      const issue = await boardStep(
        room,
        `the action ${action.title}`,
        () => fileAction(room, projectId, action),
        null,
      );
      if (issue) filed.push({ ...issue, title: action.title });
    }
  }
  await boardStep(
    room,
    'the last meeting’s notes',
    () => writeNotes(room, meetingId, filed),
    undefined,
  );
  return filed.map((f) => f.id);
}

/**
 * The last board meeting, once: called, answered, its agenda and paper,
 * everyone present, its motions decided, its actions and notes, its
 * minutes drafted and submitted, all moved back to its own day. One
 * already held is kept as it is.
 */
export async function holdLastMeeting(room: BoardRoom, projectId: string | null): Promise<number> {
  const held = (await meetingsOf(room, 'past')).some((m) => m.title === BOARD_MEETING_TITLE);
  if (held) return 0;
  const startsAt = lastMeetingStart(new Date());
  const meetingId = await call(room, startsAt);
  for (const who of ['owner', 'alex', 'john'] as const) await answer(room, meetingId, who, 'yes');
  await boardStep(
    room,
    'the last agenda',
    () => setAgenda(room, meetingId, LAST_AGENDA),
    undefined,
  );
  await boardStep(
    room,
    'the last papers',
    () => setPapers(room, meetingId, [CYBER_PAPER]),
    undefined,
  );
  await boardStep(
    room,
    'the last meeting called ahead',
    () => backdateLastCall(meetingId, startsAt),
    undefined,
  );
  await boardStep(
    room,
    'attendance at the last meeting',
    () => markPresent(room, meetingId),
    undefined,
  );
  for (const motion of LAST_MOTIONS) {
    await boardStep(
      room,
      `the motion ${motion.text}`,
      () => decide(room, meetingId, motion),
      undefined,
    );
  }
  const actionIds = await actionsAndNotes(room, meetingId, projectId);
  await boardStep(room, 'the last minutes', () => minute(room, meetingId), undefined);
  await boardStep(
    room,
    'moving the last meeting to its day',
    () => backdateLastMeeting(meetingId, startsAt, actionIds),
    undefined,
  );
  room.log(`${room.people.mia.name} minuted the board meeting of ${startsAt.toDateString()}`);
  return 1;
}

/** Each person marks the papers they have read. */
async function readPapers(room: BoardRoom, meetingId: string) {
  for (const who of EVERYONE) {
    for (const title of PAPERS_READ[who]) {
      const id = documentId(room, title);
      if (!id) continue;
      await room.people[who].call('POST', `${base(room)}/meetings/${meetingId}/papers/${id}/read`);
    }
  }
}

/** Alex, away, names John to cast Director 2's vote. */
async function appointProxy(room: BoardRoom, meetingId: string) {
  const seatId = votingSeatOf(room, 'alex');
  if (!seatId) throw new Error('Alex holds no voting seat');
  await room.people.alex.call('POST', `${base(room)}/meetings/${meetingId}/proxies`, {
    seatId,
    proxyUserId: idOf(room, 'john'),
    instructions: PROXY_INSTRUCTIONS,
  });
}

/**
 * The next board meeting, when none is on today or tomorrow: its agenda
 * and papers, the owner and John coming, Alex sending apologies and a
 * proxy, a few papers read, and notice given ten days ago.
 */
export async function holdNextMeeting(room: BoardRoom): Promise<number> {
  const until = localMidnight(new Date(), 2).getTime();
  const soon = (await meetingsOf(room, 'upcoming')).some(
    (m) => m.title === BOARD_MEETING_TITLE && new Date(m.startsAt).getTime() < until,
  );
  if (soon) return 0;
  const startsAt = nextMeetingStart(new Date());
  const meetingId = await call(room, startsAt);
  await boardStep(
    room,
    'the next meeting called ahead',
    () => backdateNextNotice(meetingId),
    undefined,
  );
  await answer(room, meetingId, 'owner', 'yes');
  await answer(room, meetingId, 'john', 'yes');
  await answer(room, meetingId, 'alex', 'no');
  await boardStep(room, 'the agenda', () => setAgenda(room, meetingId, NEXT_AGENDA), undefined);
  await boardStep(room, 'the papers', () => setPapers(room, meetingId, NEXT_PAPERS), undefined);
  await boardStep(room, 'papers read', () => readPapers(room, meetingId), undefined);
  await boardStep(room, 'Alex’s proxy', () => appointProxy(room, meetingId), undefined);
  room.log(
    `${room.people.mia.name} called the board meeting for ${startsAt.toString().slice(0, 21)}`,
  );
  return 1;
}

/** The Audit and risk committee's next meeting, called by its chair, when it has none. */
export async function meetAsCommittee(room: BoardRoom): Promise<number> {
  const { committees } = await room.people.owner.call<{
    committees: { id: string; name: string; nextMeeting: unknown }[];
  }>('GET', `${base(room)}/committees`);
  const audit = committees.find((c) => c.name === AUDIT_COMMITTEE);
  if (!audit || audit.nextMeeting) return 0;
  const ids = idsOf(room);
  const { meeting } = await room.people.john.call<{ meeting: { id: string } }>(
    'POST',
    `${base(room)}/meetings`,
    {
      title: COMMITTEE_MEETING.title,
      agenda: COMMITTEE_MEETING.agenda,
      startsAt: committeeMeetingStart(new Date()).toISOString(),
      durationMinutes: COMMITTEE_MEETING.minutes,
      attendeeIds: [ids.alex, ids.mia],
      timeZone: TIME_ZONE,
      committeeId: audit.id,
    },
  );
  await answer(room, meeting.id, 'alex', 'yes');
  await answer(room, meeting.id, 'mia', 'yes');
  return 1;
}
