/**
 * Faint words inside a row that can be the chosen one (an open
 * conversation, a picked version, the highlighted choice in a menu).
 *
 * The selection tint, the accent at 15% under the row, leaves `faint`
 * below 4.5:1 in every theme (tests/selection-ink.test.ts works it out),
 * so on the chosen row the words step up to `muted`, which passes. The row
 * carries `group` and says it is chosen with `aria-selected`,
 * `aria-pressed` or `aria-current="page"`.
 */
export const ON_TINT_FAINT =
  'text-faint group-aria-selected:text-muted group-aria-pressed:text-muted group-aria-[current=page]:text-muted';
