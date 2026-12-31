import { dayAfter } from './seats.ts';

/**
 * Surveys, such as a board's yearly self-evaluation, without a database or
 * React, so the API, the web app and the tests agree.
 *
 * The rules, kept simple on purpose and written down here:
 * - Owners and admins make a survey, remind and close it. It asks every
 *   member (never a guest or an agent), the holders of voting seats today,
 *   or chosen members; who is asked is fixed when it opens.
 * - Each person asked answers once. Their answers are kept without their
 *   name: the survey records only that they answered, and on which day.
 * - Results are totals: for a rating, how many gave each of 1 to 5 and the
 *   average; for a written answer, the words, in no particular order.
 *   Nothing but the number of answers shows until at least
 *   `SURVEY_MIN_ANSWERS_SHOWN` people have answered, and a question with
 *   fewer answers than that shows only its count.
 * - Results show only once the survey has closed, to its owners and admins
 *   and to the people asked: while it is open, totals that moved after
 *   one answer could say how that person answered. Until then managers
 *   see only how many have answered.
 * - A survey is open through its closing day (a UTC calendar day, as a
 *   seat's term) and closes on the day after, or sooner by hand.
 */

export const SURVEY_AUDIENCES = ['everyone', 'voting_seats', 'chosen'] as const;
export type SurveyAudience = (typeof SURVEY_AUDIENCES)[number];

export const SURVEY_STATES = ['open', 'closed'] as const;
export type SurveyState = (typeof SURVEY_STATES)[number];

export const SURVEY_QUESTION_KINDS = ['rating', 'text'] as const;
export type SurveyQuestionKind = (typeof SURVEY_QUESTION_KINDS)[number];

export const SURVEY_TITLE_MAX = 200;
export const SURVEY_INTRO_MAX = 2000;
export const SURVEY_PROMPT_MAX = 300;
/** The longest written answer. */
export const SURVEY_ANSWER_MAX = 2000;
export const SURVEY_QUESTIONS_MIN = 1;
export const SURVEY_QUESTIONS_MAX = 20;

/** A rating is a whole number from 1 (strongly disagree) to 5 (strongly agree). */
export const SURVEY_RATINGS = [1, 2, 3, 4, 5] as const;
export const SURVEY_RATING_MIN = 1;
export const SURVEY_RATING_MAX = 5;

/**
 * Fewer answers than this and results say only how many answered: with one
 * or two, a total would say what someone said. The rule secret ballots and
 * check ins already follow.
 */
export const SURVEY_MIN_ANSWERS_SHOWN = 3;

/**
 * The most surveys a workspace keeps open at once. Each one notifies the
 * people it asks, so the cap also keeps a workspace from being flooded.
 */
export const SURVEYS_OPEN_MAX = 10;

/** The most people a survey asks by name. */
export const SURVEY_PEOPLE_MAX = 500;

/** Surveys made, answers sent, reminders and closes one person makes in a minute. */
export const SURVEY_WRITES_PER_MINUTE = 30;

/** How long after a reminder the next may be sent: a day. */
export const SURVEY_REMIND_GAP_MS = 24 * 60 * 60 * 1000;

/** The most surveys a workspace's list shows. */
export const SURVEYS_LISTED = 100;

/** The most surveys Your day lists. */
export const MY_SURVEYS_SHOWN = 20;

/** What a person's own account copy says of their survey answers. */
export const SURVEY_COPY_NOTE =
  'Your answers to surveys are kept without your name, so nothing ties them to you and they are not in this copy. It lists only the surveys you were asked and the day you answered.';

/** Whether a survey open through `closesOn` is past it on `today` (both calendar days). */
export function surveyPastClosing(closesOn: string, today: string): boolean {
  return today > closesOn;
}

/** When a survey left open through `closesOn` closed: the start of the next day, UTC. */
export function surveyClosedAt(closesOn: string): Date {
  return new Date(`${dayAfter(closesOn)}T00:00:00.000Z`);
}

/** Whether results may show anything but how many answered. */
export function surveyResultsShown(answered: number): boolean {
  return answered >= SURVEY_MIN_ANSWERS_SHOWN;
}

/** How a rating question was answered: how many gave each of 1 to 5, and the average. */
export type RatingTotals = {
  /** `counts[0]` gave 1, through `counts[4]`, who gave 5. */
  counts: number[];
  answers: number;
  /** To one decimal place; null with no answers. */
  average: number | null;
};

/** The totals of these ratings; anything outside 1 to 5 is not counted. */
export function ratingTotals(ratings: readonly number[]): RatingTotals {
  const counts = SURVEY_RATINGS.map((value) => ratings.filter((r) => r === value).length);
  const answers = counts.reduce((sum, n) => sum + n, 0);
  const sum = counts.reduce((total, n, i) => total + n * (i + 1), 0);
  const average = answers === 0 ? null : Math.round((sum / answers) * 10) / 10;
  return { counts, answers, average };
}

/** A random whole number from 0 to below `n`, from the platform's secure generator. */
function randomBelow(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const word = new Uint32Array(1);
  do crypto.getRandomValues(word);
  while (word[0]! >= limit);
  return word[0]! % n;
}

/**
 * A copy of `list` in a random order (Fisher and Yates, with the secure
 * generator): how a person's answers are written, so the order of the rows
 * says nothing of who sent them, and how written answers are shown.
 */
export function shuffled<T>(list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomBelow(i + 1);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export type SurveyQuestionLike = { id: string; kind: SurveyQuestionKind };
export type SurveyAnswerLike = { questionId: string; rating: number | null; text: string | null };

/** One question's result: its totals once enough answered it, else only how many did. */
export type QuestionResult =
  | { questionId: string; kind: 'rating'; answers: number; shown: true; totals: RatingTotals }
  | { questionId: string; kind: 'text'; answers: number; shown: true; texts: string[] }
  | { questionId: string; kind: SurveyQuestionKind; answers: number; shown: false };

export type SurveyResults = {
  /** How many people have sent answers, kept even once they leave. */
  answered: number;
  /** Each question's result, in the survey's order; null while too few have answered. */
  questions: QuestionResult[] | null;
};

function questionResult(question: SurveyQuestionLike, answers: readonly SurveyAnswerLike[]) {
  const mine = answers.filter((answer) => answer.questionId === question.id);
  const base = { questionId: question.id, answers: mine.length };
  if (!surveyResultsShown(mine.length)) {
    return { ...base, kind: question.kind, shown: false } as const;
  }
  if (question.kind === 'rating') {
    const ratings = mine.flatMap((answer) => (answer.rating === null ? [] : [answer.rating]));
    return { ...base, kind: 'rating', shown: true, totals: ratingTotals(ratings) } as const;
  }
  const texts = mine.flatMap((answer) => (answer.text === null ? [] : [answer.text]));
  return { ...base, kind: 'text', shown: true, texts: shuffled(texts) } as const;
}

/**
 * A survey's results by the rules above: from `answered` people's answers
 * to `questions` (in order), totals only, written answers in a new random
 * order each time.
 */
export function surveyResults(
  questions: readonly SurveyQuestionLike[],
  answers: readonly SurveyAnswerLike[],
  answered: number,
): SurveyResults {
  if (!surveyResultsShown(answered)) return { answered, questions: null };
  return { answered, questions: questions.map((question) => questionResult(question, answers)) };
}

export type SurveyQuestionRule = SurveyQuestionLike & { prompt: string; required: boolean };

/** An answer as sent: a rating, or words, for one question. */
export type SentAnswer = { questionId: string; rating?: number; text?: string };

/** An answer row to write: no person, no time. */
export type AnswerRow = {
  questionId: string;
  kind: SurveyQuestionKind;
  rating: number | null;
  text: string | null;
};

/**
 * Check a person's answers against the survey's questions: each answers
 * one of them, once, in its kind (a rating for a rating question, words
 * for a written one), and every required question is answered. The rows
 * to write, or why not, naming the first question at fault by its number.
 */
export function checkSurveyAnswers(
  questions: readonly SurveyQuestionRule[],
  sent: readonly SentAnswer[],
): { ok: true; rows: AnswerRow[] } | { ok: false; message: string } {
  const byId = new Map(questions.map((question, i) => [question.id, { question, n: i + 1 }]));
  const seen = new Set<string>();
  const rows: AnswerRow[] = [];
  for (const answer of sent) {
    const found = byId.get(answer.questionId);
    if (!found) return { ok: false, message: 'Answer only this survey’s questions' };
    if (seen.has(answer.questionId)) return { ok: false, message: 'Answer each question once' };
    seen.add(answer.questionId);
    const { question, n } = found;
    if (question.kind === 'rating' && answer.rating === undefined) {
      return { ok: false, message: `Question ${n} takes a rating from 1 to 5` };
    }
    if (question.kind === 'text' && answer.text === undefined) {
      return { ok: false, message: `Question ${n} takes a written answer` };
    }
    rows.push({
      questionId: question.id,
      kind: question.kind,
      rating: question.kind === 'rating' ? (answer.rating ?? null) : null,
      text: question.kind === 'text' ? (answer.text ?? null) : null,
    });
  }
  const missing = questions.findIndex((question) => question.required && !seen.has(question.id));
  if (missing >= 0) return { ok: false, message: `Question ${missing + 1} needs an answer` };
  return { ok: true, rows };
}

/** Who reads a survey's results: owners, admins and the people asked, once it has closed. */
export function mayReadResults(viewer: {
  manages: boolean;
  asked: boolean;
  state: SurveyState;
}): boolean {
  return viewer.state === 'closed' && (viewer.manages || viewer.asked);
}

/** Whether a reminder may go now: never sent, or the last one a day or more ago. */
export function surveyMayRemind(lastRemindedAt: Date | string | null, now: Date): boolean {
  if (lastRemindedAt === null) return true;
  return now.getTime() - new Date(lastRemindedAt).getTime() >= SURVEY_REMIND_GAP_MS;
}

/** How a survey stands: how many of those counted have answered. */
export function surveyProgress(people: readonly { answeredOn: string | null }[]): {
  answered: number;
  total: number;
} {
  const answered = people.filter((person) => person.answeredOn !== null).length;
  return { answered, total: people.length };
}
