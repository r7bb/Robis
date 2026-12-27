import { FOLD_PROPERTIES_BELOW } from './properties-summary.ts';

/**
 * How an issue sits in the room it has, measured, not the window, so the
 * open chat and the peek count (issue-detail.tsx):
 *
 * - `beside`: the title, words and conversation on the left, the
 *   properties in a rail on the right;
 * - `twoUp`: the properties above the words, two to a line;
 * - `folded`: too narrow for that (a phone), one line that opens them.
 *
 * The rail goes beside only from 976px: beside the open chat below a 1600
 * window (1440 leaves about 808px, 1599 about 967px) it left the words
 * about 460px and the rail 270px, cutting values short (UI review 2,
 * finding D). With the chat shut a 1280 window still has it beside.
 */
export const RAIL_BESIDE_FROM = 976;

export type IssueShape = 'beside' | 'twoUp' | 'folded';

export function issueShape(width: number): IssueShape {
  if (width >= RAIL_BESIDE_FROM) return 'beside';
  return width >= FOLD_PROPERTIES_BELOW ? 'twoUp' : 'folded';
}
