import {
  DEMO_TITLE_MAX,
  PUBLIC_SAMPLE_ISSUES,
  type PublicSampleIssue,
  type PublicSimilarAnswer,
  type PublicSimilarModel,
} from '@robis/shared';

/**
 * The words and sums behind "Catch the duplicate" (`catch-the-duplicate.tsx`),
 * in plain .ts so the tests can read them. Every figure quoted here is from
 * the ML README's held-out test half; none is made up for the page.
 */

/** Titles to try in one click: two plain repeats, a near miss, and one with no match. */
export const EXAMPLE_TITLES = [
  'Throttle the auth endpoints against brute force',
  'Contact form breaks on my phone',
  'Redirect old pages to the new site',
  'Rate limit the search endpoint',
  'Export invoices as PDF',
] as const;

/** Which model answered, in words. */
export const MODEL_NAMES: Record<PublicSimilarModel, string> = {
  embeddings: 'a small sentence model (MiniLM)',
  words: 'word matching (TF-IDF)',
};

/**
 * How often it is right, for whichever model answered: the second labelled
 * set's test half in `robis-ml/README.md` (precision as hints shown, recall
 * as duplicate pairs). The set was written by the model's author.
 */
export const HOW_OFTEN_RIGHT: Record<PublicSimilarModel, string> = {
  embeddings:
    'On a held-out test set written by its author, 23 of the 26 hints it showed were right, and it found 23 of 35 real duplicates.',
  words:
    'On a held-out test set written by its author, 12 of the 18 hints it showed were right, and it found 12 of 35 real duplicates.',
};

/** A score as people read it: two decimals. */
export function scoreText(score: number): string {
  return score.toFixed(2);
}

/** Why the title cannot be sent yet, or null when it can. */
export function titleProblem(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed) return 'Type an issue title first, or pick one of the examples.';
  if (trimmed.length > DEMO_TITLE_MAX) return `Keep it to ${DEMO_TITLE_MAX} characters.`;
  return null;
}

/** What a screen reader hears when the answer arrives. */
export function similarAnnouncement(answer: PublicSimilarAnswer): string {
  const bar = `Only scores of ${scoreText(answer.threshold)} or more are shown.`;
  if (!answer.similar.length) {
    return `No possible duplicate among the ${answer.sampleSize} sample issues. ${bar}`;
  }
  const found = answer.similar
    .map((match) => `${match.title}, score ${scoreText(match.score)}`)
    .join('; ');
  const count =
    answer.similar.length === 1
      ? '1 possible duplicate'
      : `${answer.similar.length} possible duplicates`;
  return `${count}: ${found}. ${bar}`;
}

/** The board a sample issue sits on, for the result rows. */
export function boardOf(id: string): string | null {
  return PUBLIC_SAMPLE_ISSUES.find((issue) => issue.id === id)?.board ?? null;
}

/** The sample, board by board, in the order it is searched. */
export function sampleByBoard(): { board: string; issues: PublicSampleIssue[] }[] {
  const boards: { board: string; issues: PublicSampleIssue[] }[] = [];
  for (const issue of PUBLIC_SAMPLE_ISSUES) {
    const group = boards.find((entry) => entry.board === issue.board);
    if (group) group.issues.push(issue);
    else boards.push({ board: issue.board, issues: [issue] });
  }
  return boards;
}

/** Where a score sits on a 0 to 1 line, as a percentage for a style. */
export function percentOf(score: number): string {
  return `${Math.round(Math.min(1, Math.max(0, score)) * 1000) / 10}%`;
}
