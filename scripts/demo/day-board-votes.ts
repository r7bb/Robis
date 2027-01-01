/**
 * Deciding and asking without a meeting, in demo:day (day-board.ts): a
 * written resolution that passed twelve days ago and one open now,
 * waiting on the owner's seat; the board's self-evaluation open with two
 * answers in, and the review of the last meeting answered by everyone and
 * closed.
 */

import {
  MEETING_REVIEW,
  MEETING_REVIEW_ANSWERS,
  NEXT_RESOLUTION,
  PASSED_RESOLUTION,
  SELF_EVALUATION,
  SELF_EVALUATION_ANSWERS,
  type SurveyPlan,
} from './day-board-content.ts';
import { backdateResolution } from './day-board-history.ts';
import { votingSeatOf } from './day-board-meetings.ts';
import { type Cast, passedResolutionAt } from './day-board-plan.ts';
import { type BoardRoom, base, boardStep, idsOf } from './day-board-room.ts';
import { localDay } from './day-dates.ts';

const CAST: readonly Cast[] = ['owner', 'alex', 'john', 'mia'];
const HOUR_MS = 3_600_000;
/** The open resolution closes in five days. */
const OPEN_FOR_DAYS = 5;
/** The self-evaluation stays open two weeks; the review closes once answered. */
const SELF_EVALUATION_DAYS = 14;
const REVIEW_DAYS = 3;

type Resolution = { id: string; text: string; state: string };

/** `who` answers for their voting seat. */
async function agree(room: BoardRoom, resolutionId: string, who: Cast) {
  const seatId = votingSeatOf(room, who);
  if (!seatId) throw new Error(`${room.people[who].name} holds no voting seat`);
  await room.people[who].call('POST', `${base(room)}/resolutions/${resolutionId}/answers`, {
    seatId,
    answer: 'agree',
  });
}

async function propose(
  room: BoardRoom,
  plan: typeof NEXT_RESOLUTION | typeof PASSED_RESOLUTION,
  days: number,
) {
  const { resolution } = await room.people.owner.call<{ resolution: Resolution }>(
    'POST',
    `${base(room)}/resolutions`,
    { ...plan, closesAt: new Date(Date.now() + days * 24 * HOUR_MS).toISOString() },
  );
  return resolution;
}

/** The bank account resolution, agreed by every seat, then moved back twelve days. */
async function passOne(room: BoardRoom): Promise<number> {
  const resolution = await propose(room, PASSED_RESOLUTION, OPEN_FOR_DAYS);
  for (const who of ['owner', 'alex', 'john'] as const) await agree(room, resolution.id, who);
  await backdateResolution(resolution.id, passedResolutionAt(new Date()));
  room.log(`the board passed a written resolution: ${PASSED_RESOLUTION.text.slice(0, 60)}...`);
  return 1;
}

/** The share options resolution, open, with Alex's agreement in. */
async function openOne(room: BoardRoom): Promise<number> {
  const resolution = await propose(room, NEXT_RESOLUTION, OPEN_FOR_DAYS);
  await agree(room, resolution.id, 'alex');
  return 1;
}

/** Each written resolution, proposed once: matched by its words, whatever became of it. */
export async function passResolutions(room: BoardRoom) {
  const { resolutions } = await room.people.owner.call<{ resolutions: Resolution[] }>(
    'GET',
    `${base(room)}/resolutions`,
  );
  const has = (text: string) => resolutions.some((r) => r.text === text);
  return {
    resolutionsPassed: has(PASSED_RESOLUTION.text)
      ? 0
      : await boardStep(room, 'the passed resolution', () => passOne(room), 0),
    resolutionsOpen: has(NEXT_RESOLUTION.text)
      ? 0
      : await boardStep(room, 'the open resolution', () => openOne(room), 0),
  };
}

type Survey = { id: string; title: string; questions: { id: string; kind: string }[] };

/** A survey opened by the owner from one of the app's templates. */
async function open(
  room: BoardRoom,
  plan: SurveyPlan,
  asked: { audience: 'voting_seats' } | { audience: 'chosen'; userIds: string[] },
  days: number,
) {
  const { survey } = await room.people.owner.call<{ survey: Survey }>(
    'POST',
    `${base(room)}/surveys`,
    {
      title: plan.title,
      intro: plan.intro,
      ...asked,
      closesOn: localDay(new Date(), days),
      questions: plan.questions,
    },
  );
  return survey;
}

/** `who`'s answers: their ratings in order, then their words, a blank one left out. */
async function answerSurvey(
  room: BoardRoom,
  survey: Survey,
  who: Cast,
  given: { ratings: readonly number[]; texts: readonly (string | null)[] },
) {
  const ratings = survey.questions.filter((q) => q.kind === 'rating');
  const texts = survey.questions.filter((q) => q.kind === 'text');
  const answers = [
    ...ratings.map((q, i) => ({ questionId: q.id, rating: given.ratings[i] })),
    ...texts.flatMap((q, i) =>
      given.texts[i] ? [{ questionId: q.id, text: given.texts[i] }] : [],
    ),
  ];
  await room.people[who].call('POST', `${base(room)}/surveys/${survey.id}/answers`, { answers });
}

/** The self-evaluation, asked of the voting seats: Alex and John have answered, the owner not yet. */
async function selfEvaluation(room: BoardRoom): Promise<number> {
  const survey = await open(
    room,
    SELF_EVALUATION,
    { audience: 'voting_seats' },
    SELF_EVALUATION_DAYS,
  );
  for (const who of CAST) {
    const given = SELF_EVALUATION_ANSWERS[who];
    if (given) await answerSurvey(room, survey, who, given);
  }
  return 1;
}

/** How the last meeting went, asked of all four, answered by all, then closed so its results show. */
async function meetingReview(room: BoardRoom): Promise<number> {
  const ids = idsOf(room);
  const survey = await open(
    room,
    MEETING_REVIEW,
    { audience: 'chosen', userIds: Object.values(ids) },
    REVIEW_DAYS,
  );
  for (const who of CAST) await answerSurvey(room, survey, who, MEETING_REVIEW_ANSWERS[who]);
  await room.people.owner.call('POST', `${base(room)}/surveys/${survey.id}/close`, {});
  return 1;
}

/** Each survey, opened once: matched by its title. */
export async function askSurveys(room: BoardRoom) {
  const { surveys } = await room.people.owner.call<{ surveys: { title: string }[] }>(
    'GET',
    `${base(room)}/surveys`,
  );
  const has = (title: string) => surveys.some((s) => s.title === title);
  return {
    selfEvaluations: has(SELF_EVALUATION.title)
      ? 0
      : await boardStep(room, 'the self-evaluation', () => selfEvaluation(room), 0),
    meetingReviews: has(MEETING_REVIEW.title)
      ? 0
      : await boardStep(room, 'the meeting review', () => meetingReview(room), 0),
  };
}
