import {
  askTeamToAgree,
  checkinResponses,
  checkinRounds,
  currentCharterVersion,
  documents,
  recordAudit,
  type Tx,
  textSnapshot,
} from '@robis/database';
import { COURSE_CONSENT_VERSION, roundOpeningDay, roundWindow } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { agreeToCharter, chooseCharter } from '../charter/write.ts';
import { scheduleOf, settingsRowOf } from '../checkins/store.ts';
import { type CheckinAnswerInput, storeCheckinAnswer } from '../checkins/write.ts';
import { answerCourse, markObserver, setCourseMode } from '../course/write.ts';

/**
 * A course workspace for demo data (D4, D5), made through the same writes
 * as the routes: course mode turned on some weeks ago, so its check ins
 * have had a round; everyone in the team saying yes to what it records; a
 * charter chosen and agreed to; that first round over, with the team's
 * answers in it; and a guest as the observer.
 */

/** How long ago course mode was turned on: long enough for one round to open and close. */
const COURSE_STARTED_DAYS_AGO = 33;
const DAY_MS = 86_400_000;
/** Answers come in over the round's first days, this many hours apart. */
const ANSWER_SPACING_HOURS = 20;
const HOUR_MS = 3_600_000;

type Person = { id: string };

export type DemoCourse = {
  workspaceId: string;
  /** An owner of the workspace: turns course mode on, chooses the charter and the observer. */
  owner: Person;
  timeZone: string;
  now: Date;
  /** Everyone in the team, the owner among them: each says yes to course mode. */
  team: readonly Person[];
  charter: { title: string; body: string };
  /** Of the team, who has agreed to the charter; the rest are asked to. */
  agreed: readonly string[];
  /** Answers to the round now over, each by a person in the team. */
  answers: readonly { userId: string; answer: CheckinAnswerInput }[];
  /** A guest of the workspace, made the observer; none, none is. */
  observerId: string | null;
};

const human = (person: Person) => ({ id: person.id, kind: 'human' as const });

/** The charter: a document of the team's, chosen, agreed to by some, and the rest asked. */
async function addCharter(tx: Tx, course: DemoCourse) {
  const { workspaceId, owner, charter } = course;
  const [made] = await tx
    .insert(documents)
    .values({
      workspaceId,
      title: charter.title,
      snapshot: textSnapshot(charter.body),
      searchText: charter.body,
      createdBy: owner.id,
    })
    .returning({ id: documents.id });
  const doc = { id: made!.id, title: charter.title, projectId: null };
  await recordAudit(tx, human(owner), {
    workspaceId,
    entityType: 'document',
    entityId: doc.id,
    eventType: 'document.created',
    payload: { title: doc.title, projectId: null },
  });
  const version = await currentCharterVersion(tx, doc.id);
  await chooseCharter(tx, human(owner), workspaceId, doc, version);
  for (const userId of course.agreed) {
    await agreeToCharter(tx, human({ id: userId }), workspaceId, doc, version);
  }
  await askTeamToAgree(tx, {
    workspaceId,
    documentId: doc.id,
    title: doc.title,
    version,
    change: 'chosen',
    actorId: owner.id,
  });
  return doc.id;
}

/**
 * The schedule's first round, opened and closed as the worker would have,
 * answered while it was open. Refused if it is not over yet.
 */
async function addClosedRound(tx: Tx, course: DemoCourse) {
  const { workspaceId } = course;
  const row = await settingsRowOf(tx, workspaceId);
  const schedule = row ? scheduleOf(row) : null;
  if (!schedule) throw new Error('Check ins are not on in this course workspace');
  const opensOn = roundOpeningDay(schedule, 0);
  const { opensAt, closesAt } = roundWindow(opensOn, schedule.timeZone);
  if (closesAt > course.now) throw new Error('The first check in round is not over yet');
  const [round] = await tx
    .insert(checkinRounds)
    .values({ workspaceId, opensOn, opensAt, closesAt, closedAt: closesAt })
    .returning({ id: checkinRounds.id });
  const roundId = round!.id;
  for (const [index, { userId, answer }] of course.answers.entries()) {
    await storeCheckinAnswer(tx, human({ id: userId }), { workspaceId, roundId }, answer);
    // As if given while the round was open, a while apart.
    const at = new Date(opensAt.getTime() + (index + 1) * ANSWER_SPACING_HOURS * HOUR_MS);
    await tx
      .update(checkinResponses)
      .set({ submittedAt: at, updatedAt: at })
      .where(
        and(
          eq(checkinResponses.workspaceId, workspaceId),
          eq(checkinResponses.roundId, roundId),
          eq(checkinResponses.userId, userId),
        ),
      );
  }
  return roundId;
}

/** Make the course in this workspace, inside the caller's transaction. */
export async function fillDemoCourse(tx: Tx, course: DemoCourse) {
  const { workspaceId, owner } = course;
  const startedAt = new Date(course.now.getTime() - COURSE_STARTED_DAYS_AGO * DAY_MS);
  await setCourseMode(tx, human(owner), workspaceId, {
    on: true,
    zone: course.timeZone,
    now: startedAt,
  });
  for (const person of course.team) {
    await answerCourse(tx, {
      workspaceId,
      userId: person.id,
      answer: 'yes',
      version: COURSE_CONSENT_VERSION,
      requestId: null,
    });
  }
  const charterId = await addCharter(tx, course);
  const roundId = await addClosedRound(tx, course);
  if (course.observerId) {
    await markObserver(tx, human(owner), {
      workspaceId,
      userId: course.observerId,
      observer: true,
    });
  }
  return { charterId, roundId };
}
