import { expect } from 'bun:test';
import { notifications, surveys } from '@robis/database';
import { dayBefore, seatToday } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  createActor,
  createWorkspace,
  getHarness,
  request,
} from './harness.ts';

/**
 * A workspace for the survey tests: its owner, an admin, four members
 * (Ana, Ben, Cy and Dee), a guest, an agent, and a stranger with a
 * workspace of their own.
 */

type Question = { id: string; position: number; kind: 'rating' | 'text'; prompt: string };
type Result = {
  questionId: string;
  kind: string;
  answers: number;
  shown: boolean;
  totals?: { counts: number[]; answers: number; average: number | null };
  texts?: string[];
};

export type Survey = {
  id: string;
  title: string;
  audience: string;
  state: 'open' | 'closed';
  closesOn: string;
  closedAt: string | null;
  questionCount: number;
  me: { asked: boolean; answeredOn: string | null };
  progress: { answered: number; total: number } | null;
  intro: string | null;
  createdByName: string | null;
  questions: Question[];
  canManage: boolean;
  waiting: { userId: string; name: string }[] | null;
  lastRemindedAt: string | null;
  results: { answered: number; questions: Result[] | null } | null;
};

/** A day far enough ahead that no test runs past it. */
const LATER = '2099-01-31';

export async function team() {
  const owner = await createActor('Olive Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const people: Actor[] = [];
  // One at a time: sign-ups are rate limited.
  for (const name of ['Adam Admin', 'Ana', 'Ben', 'Cy', 'Dee', 'Gus Guest', 'Stranger']) {
    people.push(await createActor(name));
  }
  const [admin, ana, ben, cy, dee, guest, stranger] = people as [
    Actor,
    Actor,
    Actor,
    Actor,
    Actor,
    Actor,
    Actor,
  ];
  await addMember(owner, workspace.id, admin, 'ADMIN');
  for (const member of [ana, ben, cy, dee]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const elsewhere = await createWorkspace(stranger, 'Elsewhere');
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Survey bot', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${made.json().token.secret}` };
  return {
    workspaceId: workspace.id,
    ws,
    owner,
    admin,
    ana,
    ben,
    cy,
    dee,
    guest,
    stranger,
    elsewhere: `/workspaces/${elsewhere.id}`,
    agent,
  };
}

export type Team = Awaited<ReturnType<typeof team>>;

/** A survey with a required rating and an optional written question, asking everyone. */
export function surveyBody(change: Record<string, unknown> = {}) {
  return {
    title: 'Board self-evaluation',
    audience: 'everyone',
    closesOn: LATER,
    questions: [
      { kind: 'rating', prompt: 'Papers arrive in good time.', required: true },
      { kind: 'text', prompt: 'What should the board do more of?', required: false },
    ],
    ...change,
  };
}

type Who = Actor | { headers: Record<string, string> };
const as = (who: Who) => ('headers' in who ? { headers: who.headers } : { actor: who });

export function create(s: { ws: string }, who: Who, body: object = surveyBody(), ws = s.ws) {
  return request(`${ws}/surveys`, { method: 'POST', payload: body, ...as(who) });
}

/** Open a survey and return it as its maker reads it. */
export async function opened(s: Team, body: object = surveyBody(), who: Actor = s.owner) {
  const made = await create(s, who, body);
  expect(made.statusCode).toBe(201);
  return made.json().survey as Survey;
}

export async function read(s: { ws: string }, who: Who, surveyId: string): Promise<Survey> {
  const got = await request(`${s.ws}/surveys/${surveyId}`, as(who));
  expect(got.statusCode).toBe(200);
  return got.json().survey as Survey;
}

export function answer(s: { ws: string }, who: Who, surveyId: string, answers: object[]) {
  return request(`${s.ws}/surveys/${surveyId}/answers`, {
    method: 'POST',
    payload: { answers },
    ...as(who),
  });
}

/** Answer the usual survey: a rating and, if given, some words. */
export async function answered(
  s: { ws: string },
  who: Actor,
  survey: Survey,
  rating: number,
  text?: string,
) {
  const [first, second] = survey.questions;
  const answers: object[] = [{ questionId: first!.id, rating }];
  if (text !== undefined) answers.push({ questionId: second!.id, text });
  const sent = await answer(s, who, survey.id, answers);
  expect(sent.statusCode).toBe(200);
  return sent.json().survey as Survey;
}

export function act(s: { ws: string }, who: Who, surveyId: string, what: 'remind' | 'close') {
  return request(`${s.ws}/surveys/${surveyId}/${what}`, {
    method: 'POST',
    payload: {},
    ...as(who),
  });
}

/** Move a survey's closing day to yesterday, as if its time had run out. */
export async function closingPassed(surveyId: string) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(surveys)
    .set({ closesOn: dayBefore(seatToday()) })
    .where(eq(surveys.id, surveyId));
}

/** The survey notices one person was sent, oldest first. */
export async function noticesOf(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'survey')))
    .orderBy(asc(notifications.createdAt));
  return rows.map((row) => JSON.parse(String(row.payload)) as Record<string, unknown>);
}

export const names = (survey: Survey) => (survey.waiting ?? []).map((person) => person.name);
