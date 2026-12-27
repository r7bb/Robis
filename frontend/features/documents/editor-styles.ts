/**
 * The document editor's classes (see `DocumentEditor`), kept apart so a
 * test can hold them to the one rule that matters: nothing drawn behind
 * the text box may change where a letter sits. No React here.
 */

/**
 * Laid out the same in both layers, so each letter drawn behind sits
 * exactly under the place the text box puts it: one font, size, line
 * height, padding and wrapping rule. `line-break` and `-webkit-nbsp-mode`
 * are what iOS gives a text box of its own (WebKit's html.css); other
 * browsers ignore both, so the two layers agree everywhere.
 */
export const SAME_LAYOUT =
  'm-0 border-0 p-4 font-[inherit] text-base leading-7 tracking-normal whitespace-pre-wrap break-words [word-break:normal] [tab-size:4] [line-break:after-white-space] [-webkit-nbsp-mode:space] sm:px-7 sm:py-6 sm:text-[15px]';

/**
 * Heading words read heavier without changing their width: a hairline
 * stroke, rather than a bolder weight, which is wider and would move every
 * letter after it away from where the caret thinks it is.
 */
export const HEADING_WORDS: Record<1 | 2 | 3, string> = {
  1: 'text-content [-webkit-text-stroke:0.045em_currentColor]',
  2: 'text-content [-webkit-text-stroke:0.035em_currentColor]',
  3: 'text-content [-webkit-text-stroke:0.025em_currentColor]',
};

/** A small rule in the margin beside the top two levels, lime for the first. */
const HEADING_RULE =
  "relative before:pointer-events-none before:absolute before:-left-2.5 before:top-[0.12em] before:h-[1em] before:w-[3px] before:rounded-full before:content-['']";
export const RULE_COLOUR: Record<1 | 2 | 3, string> = {
  1: `${HEADING_RULE} before:bg-accent`,
  2: `${HEADING_RULE} before:bg-line`,
  3: '',
};
