/**
 * The figures in the landing's "built in the open" band (`sections.tsx`).
 *
 * Every one is taken from the repository's own documents, never made up,
 * and tests/landing-hero.test.ts reads those documents to hold them to it:
 *
 * - tests: a floor under the count in docs/ROADMAP.md, the one place the
 *   count is kept, so the band stays true as tests are added;
 * - drills: the rows of the failure drills table in docs/HOW_IT_WORKS.md,
 *   which CI runs on every push;
 * - readMs: the median time to list 25 issues, from the load harness table
 *   in docs/HOW_IT_WORKS.md, measured on one laptop.
 */
export const OPEN_FIGURES = {
  testsAtLeast: 5000,
  drills: 4,
  readMs: 7,
} as const;

/** A whole number as the page writes it: 5000 as "5,000". */
export function figure(value: number): string {
  return value.toLocaleString('en-GB');
}
