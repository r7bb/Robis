import { decisions, type Tx } from '@robis/database';
import {
  createIssueSchema,
  decisionKey,
  decisionLineAt,
  followUpsIn,
  markDecisionLine,
  markFollowUp,
  type Role,
} from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { decideDecision, proposeDecision } from '../decisions/write.ts';
import { insertMeeting } from '../meetings/create.ts';
import { storeMeetingNotes, storeMeetingResponse } from '../meetings/write.ts';
import { fileIssue } from '../routes/issues.ts';

/**
 * A meeting already held, for demo data, made through the same writes as
 * the routes: scheduled with an agenda, everyone invited saying yes, its
 * notes written, one line recorded as a decision (Record decision) and
 * decided, and one follow-up made into an issue on the board (Make an
 * issue). Each marked line carries its key, as the notes screen writes
 * it, so the notes, the decision's source and the issue agree.
 */

/** What one demo meeting says. */
export type DemoPastMeeting = {
  title: string;
  agenda: string;
  durationMinutes: number;
  /** The notes as written in the meeting, before any line is marked. */
  notes: readonly string[];
  /** The line recorded as a decision, counted from 0. */
  decisionLine: number;
  /** The follow-up line made into an issue, counted from 0. */
  issueLine: number;
};

export type DemoMeetingPlace = {
  workspaceId: string;
  /** The board the follow-up's issue goes on. */
  projectId: string;
  /** Schedules it, writes the notes, records and decides the decision, files the issue. */
  organizer: { id: string; role: Role };
  /** Everyone else in it: each says yes. */
  attendeeIds: readonly string[];
  startsAt: Date;
  timeZone: string;
  now: Date;
  requestId?: string | null;
};

export type DemoMeetingIds = { meetingId: string; decisionId: string; issueId: string };

/** Where line `line` starts in the notes. */
function offsetOfLine(notes: string, line: number): number {
  return notes
    .split('\n')
    .slice(0, line)
    .reduce((at, text) => at + text.length + 1, 0);
}

/** The follow-up on `line`, made into an issue; the notes come back with it marked. */
async function fileFollowUp(
  tx: Tx,
  place: DemoMeetingPlace,
  notes: string,
  line: number,
): Promise<{ notes: string; issueId: string }> {
  const item = followUpsIn(notes).find((found) => found.line === line && !found.done);
  if (!item) throw new Error(`Demo meeting notes line ${line} is not an open follow-up`);
  const actor = { id: place.organizer.id, kind: 'human' as const, requestId: place.requestId };
  const filed = await fileIssue(tx, actor, {
    user: { id: place.organizer.id, kind: 'human' },
    workspaceId: place.workspaceId,
    projectId: place.projectId,
    input: createIssueSchema.parse({ title: item.text }),
  });
  return { notes: markFollowUp(notes, line, filed.key), issueId: filed.id };
}

/** The decision recorded from `line` and decided; the notes come back with it marked. */
async function recordDecision(
  tx: Tx,
  place: DemoMeetingPlace,
  meetingId: string,
  notes: string,
  line: number,
): Promise<{ notes: string; decisionId: string }> {
  const at = offsetOfLine(notes, line);
  const from = decisionLineAt(notes, at, at);
  if (!from || from.line !== line) {
    throw new Error(`Demo meeting notes line ${line} has no words to record`);
  }
  const { workspaceId, organizer } = place;
  const actor = { id: organizer.id, kind: 'human' as const, requestId: place.requestId };
  const reader = { id: organizer.id, role: organizer.role, agent: false };
  const decisionId = await proposeDecision(
    tx,
    workspaceId,
    { actor, reader, agent: false },
    {
      title: from.title,
      statement: from.statement,
      ownerId: organizer.id,
      sources: [{ kind: 'meeting', refId: meetingId }],
    },
  );
  await decideDecision(tx, workspaceId, decisionId, actor, reader);
  const [row] = await tx
    .select({ number: decisions.number })
    .from(decisions)
    .where(and(eq(decisions.id, decisionId), eq(decisions.workspaceId, workspaceId)));
  return { notes: markDecisionLine(notes, from, decisionKey(row!.number)), decisionId };
}

/** Make the meeting in this workspace, inside the caller's transaction. */
export async function addDemoPastMeeting(
  tx: Tx,
  place: DemoMeetingPlace,
  meeting: DemoPastMeeting,
): Promise<DemoMeetingIds> {
  const { workspaceId, organizer } = place;
  const actor = { id: organizer.id, kind: 'human' as const, requestId: place.requestId ?? null };
  const made = await insertMeeting(
    tx,
    actor,
    workspaceId,
    {
      title: meeting.title,
      agenda: meeting.agenda,
      startsAt: place.startsAt,
      durationMinutes: meeting.durationMinutes,
      joinUrl: null,
      timeZone: place.timeZone,
      repeatCount: null,
    },
    place.attendeeIds,
  );
  for (const userId of place.attendeeIds) {
    if (userId === organizer.id) continue;
    await storeMeetingResponse(
      tx,
      { id: userId, kind: 'human', requestId: place.requestId ?? null },
      {
        workspaceId,
        meeting: made,
        userId,
        response: 'yes',
        at: place.startsAt,
      },
    );
  }
  const written = meeting.notes.join('\n');
  const decided = await recordDecision(tx, place, made.id, written, meeting.decisionLine);
  const filed = await fileFollowUp(tx, place, decided.notes, meeting.issueLine);
  const saved = await storeMeetingNotes(tx, actor, {
    workspaceId,
    meetingId: made.id,
    notes: filed.notes,
    basedOn: null,
    at: place.now,
  });
  if (!saved) throw new Error('The demo meeting’s notes were saved already');
  return { meetingId: made.id, decisionId: decided.decisionId, issueId: filed.issueId };
}
