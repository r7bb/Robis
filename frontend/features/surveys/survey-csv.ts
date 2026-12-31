import { csvCell, type QuestionResult, type SurveyQuestionKind } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * A survey's totals as CSV, from the results already shown, so it holds
 * nothing the reader cannot already see: a row a question, with how many
 * answered it, how many gave each of 1 to 5 and the average. A written
 * question has its count only; its words stay on the page. A question too
 * few answered has its count and nothing else. Headers and kinds are in
 * the reader's language, and every typed cell goes through `csvCell`, so
 * a question a spreadsheet would read as a formula is kept as text.
 */

type CsvQuestion = { id: string; kind: SurveyQuestionKind; prompt: string };
type CsvResult = Pick<QuestionResult, 'questionId' | 'answers' | 'shown'> & {
  totals?: { counts: number[]; average: number | null };
};

const HEADER: readonly MessageKey[] = [
  'surveys.csv.col.question',
  'surveys.csv.col.kind',
  'surveys.csv.col.answers',
];

const KIND: Record<SurveyQuestionKind, MessageKey> = {
  rating: 'surveys.form.kind.rating',
  text: 'surveys.form.kind.text',
};

function row(question: CsvQuestion, result: CsvResult | undefined, locale: Locale): string[] {
  const counts = result?.shown && result.totals ? result.totals.counts.map(String) : [];
  const average =
    result?.shown && result.totals?.average != null ? String(result.totals.average) : '';
  const ratings = question.kind === 'rating' ? counts : [];
  return [
    csvCell(question.prompt),
    csvCell(translate(locale, KIND[question.kind])),
    String(result?.answers ?? 0),
    ...[0, 1, 2, 3, 4].map((i) => ratings[i] ?? ''),
    question.kind === 'rating' ? average : '',
  ];
}

export function surveyCsv(
  questions: readonly CsvQuestion[],
  results: readonly CsvResult[],
  locale: Locale,
): string {
  const header = [
    ...HEADER.map((key) => csvCell(translate(locale, key))),
    '1',
    '2',
    '3',
    '4',
    '5',
    csvCell(translate(locale, 'surveys.csv.col.average')),
  ];
  const rows = questions.map((question) =>
    row(
      question,
      results.find((result) => result.questionId === question.id),
      locale,
    ),
  );
  return `${[header, ...rows].map((cells) => cells.join(',')).join('\r\n')}\r\n`;
}

/** The file's name: "survey-2026-12-31.csv", the day it was downloaded. */
export function surveyCsvName(today: string): string {
  return `survey-${today}.csv`;
}
