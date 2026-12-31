import { SURVEY_QUESTIONS_MAX, type SurveyAudience, type SurveyQuestionKind } from '@robis/shared';
import { localToday } from '../../lib/due-date.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * Surveys in the web app, without React: the ready-made board
 * self-evaluation and meeting review, the new survey form's values and
 * the body they make, moving questions, and what an answer form still lacks.
 */

export const surveysHref = (workspaceId: string) => `/workspaces/${workspaceId}/surveys`;

export const surveyHref = (workspaceId: string, surveyId: string) =>
  `${surveysHref(workspaceId)}/${surveyId}`;

type TemplateQuestion = { kind: SurveyQuestionKind; prompt: MessageKey; required: boolean };

/** A ready-made survey: each part a message, so it reads in the reader's language. */
type SurveyTemplate = {
  title: MessageKey;
  intro: MessageKey;
  questions: readonly TemplateQuestion[];
};

/**
 * The board self-evaluation: eight statements to rate from strongly
 * disagree to strongly agree, on preparation, meeting time, roles,
 * strategy, risk, dissent, skills and speaking up, then two questions to
 * answer in words. Written for Robis; each prompt is a message, so it
 * reads in the reader's language.
 */
export const BOARD_SELF_EVALUATION: SurveyTemplate = {
  title: 'surveys.template.title',
  intro: 'surveys.template.intro',
  questions: [
    { kind: 'rating', prompt: 'surveys.template.papers', required: true },
    { kind: 'rating', prompt: 'surveys.template.time', required: true },
    { kind: 'rating', prompt: 'surveys.template.role', required: true },
    { kind: 'rating', prompt: 'surveys.template.lines', required: true },
    { kind: 'rating', prompt: 'surveys.template.strategy', required: true },
    { kind: 'rating', prompt: 'surveys.template.risk', required: true },
    { kind: 'rating', prompt: 'surveys.template.dissent', required: true },
    { kind: 'rating', prompt: 'surveys.template.skills', required: true },
    { kind: 'text', prompt: 'surveys.template.more', required: false },
    { kind: 'text', prompt: 'surveys.template.less', required: false },
  ],
};

/**
 * A meeting review: four statements to rate, on the papers, keeping to
 * time, being heard and leaving with clear decisions, then one thing to
 * change, to answer in words if wanted.
 */
export const MEETING_REVIEW: SurveyTemplate = {
  title: 'surveys.review.title',
  intro: 'surveys.review.intro',
  questions: [
    { kind: 'rating', prompt: 'surveys.review.papers', required: true },
    { kind: 'rating', prompt: 'surveys.review.time', required: true },
    { kind: 'rating', prompt: 'surveys.review.voice', required: true },
    { kind: 'rating', prompt: 'surveys.review.outcome', required: true },
    { kind: 'text', prompt: 'surveys.review.change', required: false },
  ],
};

/** What a new survey starts from: nothing, or one of the ready-made ones. */
export type SurveyStart = 'blank' | 'board' | 'review';

const TEMPLATES: Record<Exclude<SurveyStart, 'blank'>, SurveyTemplate> = {
  board: BOARD_SELF_EVALUATION,
  review: MEETING_REVIEW,
};

/** A week from `now` on the reader's own calendar: a sensible first closing day to change. */
export function aWeekOn(now: Date = new Date()): string {
  const day = new Date(now);
  day.setDate(day.getDate() + 7);
  return localToday(day);
}

/** A question being written: `key` keeps its place in the list steady while it moves. */
export type DraftQuestion = {
  key: string;
  kind: SurveyQuestionKind;
  prompt: string;
  required: boolean;
};

export type SurveyValues = {
  title: string;
  intro: string;
  audience: SurveyAudience;
  chosen: ReadonlySet<string>;
  closesOn: string;
  questions: readonly DraftQuestion[];
};

const newKey = () => crypto.randomUUID();

/** A new question, a rating unless said. */
export function blankQuestion(kind: SurveyQuestionKind = 'rating'): DraftQuestion {
  return { key: newKey(), kind, prompt: '', required: true };
}

/** A blank survey: one rating question, asking every member, closing on `closesOn`. */
export function blankValues(closesOn: string): SurveyValues {
  return {
    title: '',
    intro: '',
    audience: 'everyone',
    chosen: new Set(),
    closesOn,
    questions: [blankQuestion()],
  };
}

/**
 * A ready-made survey (the board self-evaluation unless said) in the
 * reader's words, keeping who is asked and the closing day.
 */
export function templateValues(
  values: SurveyValues,
  say: (key: MessageKey) => string,
  template: SurveyTemplate = BOARD_SELF_EVALUATION,
): SurveyValues {
  return {
    ...values,
    title: say(template.title),
    intro: say(template.intro),
    questions: template.questions.map((question) => ({
      key: newKey(),
      kind: question.kind,
      prompt: say(question.prompt),
      required: question.required,
    })),
  };
}

/**
 * The form after picking where to start: blank, or a ready-made survey
 * keeping who is asked and the closing day. A meeting review started from
 * a meeting keeps that meeting's own title and introduction (`own`).
 */
export function startValues(
  start: SurveyStart,
  values: SurveyValues,
  say: (key: MessageKey) => string,
  own?: Pick<SurveyValues, 'title' | 'intro'>,
): SurveyValues {
  if (start === 'blank') return blankValues(values.closesOn);
  const filled = templateValues(values, say, TEMPLATES[start]);
  return start === 'review' && own ? { ...filled, title: own.title, intro: own.intro } : filled;
}

/** The list with the question at `index` moved `by` places, or as it was at either end. */
export function moved<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const copy = [...list];
  [copy[index], copy[to]] = [copy[to]!, copy[index]!];
  return copy;
}

/** Whether one more question fits. */
export const mayAddQuestion = (questions: readonly unknown[]) =>
  questions.length < SURVEY_QUESTIONS_MAX;

/** What stops the form being sent, first found, or null when nothing does. */
export function formProblem(
  values: SurveyValues,
): 'title' | 'prompt' | 'people' | 'day' | 'questions' | null {
  if (values.title.trim() === '') return 'title';
  if (values.questions.length === 0) return 'questions';
  if (values.questions.some((question) => question.prompt.trim() === '')) return 'prompt';
  if (values.audience === 'chosen' && values.chosen.size === 0) return 'people';
  if (values.closesOn === '') return 'day';
  return null;
}

/** The body the API takes: chosen people only when the survey asks chosen people. */
export function bodyOf(values: SurveyValues) {
  return {
    title: values.title,
    intro: values.intro.trim() === '' ? null : values.intro,
    audience: values.audience,
    userIds: values.audience === 'chosen' ? [...values.chosen] : [],
    closesOn: values.closesOn,
    questions: values.questions.map(({ kind, prompt, required }) => ({ kind, prompt, required })),
  };
}

/** A person's answers as the form holds them: a rating or words, by question. */
export type Draft = Readonly<Record<string, number | string | undefined>>;

type AskedQuestion = { id: string; kind: SurveyQuestionKind; required: boolean };

/** The first required question without an answer (its number from 1), or null. */
export function firstUnanswered(questions: readonly AskedQuestion[], draft: Draft): number | null {
  const missing = questions.findIndex((question) => {
    if (!question.required) return false;
    const value = draft[question.id];
    return question.kind === 'rating'
      ? typeof value !== 'number'
      : typeof value !== 'string' || value.trim() === '';
  });
  return missing < 0 ? null : missing + 1;
}

type SendAnswer = { questionId: string; rating: number } | { questionId: string; text: string };

/** The answers to send: a rating or words for each question answered, the rest left out. */
export function answersOf(questions: readonly AskedQuestion[], draft: Draft): SendAnswer[] {
  return questions.flatMap((question): SendAnswer[] => {
    const value = draft[question.id];
    if (question.kind === 'rating') {
      return typeof value === 'number' ? [{ questionId: question.id, rating: value }] : [];
    }
    return typeof value === 'string' && value.trim() !== ''
      ? [{ questionId: question.id, text: value }]
      : [];
  });
}

/** A bar's length, as a share of the most anyone gave, from 0 to 100. */
export function barShare(count: number, counts: readonly number[]): number {
  const most = Math.max(0, ...counts);
  return most === 0 ? 0 : Math.round((count / most) * 100);
}
