import localFont from 'next/font/local';

/**
 * The wordmark's typeface: Unbounded, by The Unbounded Project Authors,
 * under the SIL Open Font License 1.1 (`fonts/OFL-Unbounded.txt`).
 *
 * Wide and round, so the word sits beside the mark's rounded bowl as if
 * cut from the same sheet. Used for the name only; the pages keep Geist.
 * The Latin file alone, as variable weights, so one file serves every size.
 */
export const wordmarkFont = localFont({
  src: './fonts/unbounded-latin-wght.woff2',
  weight: '200 900',
  display: 'swap',
  preload: true,
});
