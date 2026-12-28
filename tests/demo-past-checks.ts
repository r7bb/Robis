import { expect } from 'bun:test';
import type { DemoPastMeeting } from '@robis/api/demo-meeting';
import type { DemoRetroCard } from '@robis/api/demo-retro';
import { auditEvents, issues, meetingAttendees, meetings, projects } from '@robis/database';
import { decisionLineAt, followUpsIn, lineMarks, retroDecisionTitle } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { type Actor, getHarness, request } from './harness.ts';

/**
 * Checks shared by the seed's course workspace and the demo workspace: a
 * meeting already held whose notes recorded a decision and made an issue,
 * and a retrospective with cards, +1s and a card turned into a decision.
 * Each link is followed both ways: the notes' keys to the rows, the rows
 * back to the meeting and the card.
 */

type DecisionSummary = { id: string; key: string; title: string; status: string };

async function decisionByKey(actor: Actor, workspaceId: string, key: string) {
  const listed = (await request(`/workspaces/${workspaceId}/decisions`, { actor })).json()
    .decisions as (DecisionSummary & { projectId: string | null })[];
  const found = listed.find((decision) => decision.key === key);
  expect(found).toBeDefined();
  return found!;
}

/** The held meeting, its notes, the decision and the issue they name; their ids. */
export async function expectPastMeeting(
  actor: Actor,
  workspaceId: string,
  meeting: DemoPastMeeting,
  attendeeCount: number,
) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select()
    .from(meetings)
    .where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.title, meeting.title)));
  expect(rows).toHaveLength(1);
  const row = rows[0]!;
  expect(row.agenda).toBe(meeting.agenda);
  expect(row.startsAt.getTime()).toBeLessThan(Date.now());
  const came = await ownerDb
    .select({ response: meetingAttendees.response })
    .from(meetingAttendees)
    .where(eq(meetingAttendees.meetingId, row.id));
  expect(came.map((person) => person.response)).toEqual(Array(attendeeCount).fill('yes'));

  const saved = (
    await request(`/workspaces/${workspaceId}/meetings/${row.id}/notes`, { actor })
  ).json() as { notes: string; updatedAt: string | null };
  expect(saved.updatedAt).not.toBeNull();
  const lines = saved.notes.split('\n');
  const written = meeting.notes.join('\n');
  expect(lines).toHaveLength(meeting.notes.length);
  lines.forEach((line, index) => {
    if (index === meeting.decisionLine || index === meeting.issueLine) return;
    expect(line).toBe(meeting.notes[index]!);
  });

  // The decision line ends with the decision's key, as Record decision marks it.
  const decisionKey = lineMarks(lines[meeting.decisionLine]!).decisionKey;
  expect(decisionKey).toMatch(/^DEC-\d+$/);
  const decision = await decisionByKey(actor, workspaceId, decisionKey!);
  const start = meeting.notes
    .slice(0, meeting.decisionLine)
    .reduce((at, line) => at + line.length + 1, 0);
  expect(decision.title).toBe(decisionLineAt(written, start, start)!.title);
  expect(decision.status).toBe('decided');
  const base = `/workspaces/${workspaceId}/decisions/${decision.id}`;
  const sources = (await request(`${base}/sources`, { actor })).json().sources;
  expect(sources).toEqual([
    expect.objectContaining({ kind: 'meeting', state: 'shown', title: meeting.title }),
  ]);
  expect((await request(`${base}/verify`, { actor })).json().state).toBe('intact');

  // The follow-up is ticked with its issue's key, and that issue is the line's words.
  const followUp = followUpsIn(saved.notes).find((item) => item.line === meeting.issueLine);
  expect(followUp?.done).toBe(true);
  expect(followUp?.key).toMatch(/^[A-Z][A-Z0-9]*-\d+$/);
  const asWritten = followUpsIn(written).find((item) => item.line === meeting.issueLine)!;
  const [projectKey, number] = followUp!.key!.split('-');
  const [issue] = await ownerDb
    .select({ id: issues.id, title: issues.title })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(projects.key, projectKey!),
        eq(issues.number, Number(number)),
      ),
    );
  expect(issue?.title).toBe(asWritten.text);

  const trail = await ownerDb
    .select({ type: auditEvents.eventType })
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.entityId, row.id)));
  expect(trail.map((event) => event.type)).toEqual(
    expect.arrayContaining(['meeting.created', 'meeting.notes_saved']),
  );
  return { meetingId: row.id, startsAt: row.startsAt, decisionId: decision.id, issueId: issue!.id };
}

type CardView = {
  column: string;
  body: string;
  authorId: string | null;
  votes: number;
  decision: { id: string; key: string } | null;
};

/** The board's one retrospective, open, its cards in order with their +1s and the decision. */
export async function expectRetro(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  cards: readonly DemoRetroCard[],
  people: ReadonlyMap<string, string>,
) {
  const listed = (
    await request(`/workspaces/${workspaceId}/projects/${projectId}/retros`, { actor })
  ).json().retros as { id: string; subjectKind: string; cards: number; closedAt: unknown }[];
  const kept = cards.filter((card) => people.has(card.author));
  expect(listed).toEqual([
    expect.objectContaining({ subjectKind: 'cycle', cards: kept.length, closedAt: null }),
  ]);
  const detail = (
    await request(`/workspaces/${workspaceId}/retros/${listed[0]!.id}`, { actor })
  ).json() as { cards: CardView[] };
  expect(
    detail.cards.map(({ column, body, authorId, votes }) => ({ column, body, authorId, votes })),
  ).toEqual(
    kept.map((card) => ({
      column: card.column,
      body: card.body,
      authorId: people.get(card.author)!,
      votes: (card.votes ?? []).filter((voter) => people.has(voter)).length,
    })),
  );
  const turned = detail.cards.filter((card) => card.decision !== null);
  expect(turned.map((card) => card.body)).toEqual(
    kept.filter((card) => card.toDecision).map((card) => card.body),
  );
  const decision = await decisionByKey(actor, workspaceId, turned[0]!.decision!.key);
  expect(decision).toMatchObject({
    id: turned[0]!.decision!.id,
    status: 'proposed',
    projectId,
    title: retroDecisionTitle(turned[0]!.body),
  });
  return { retroId: listed[0]!.id, decisionId: decision.id };
}
