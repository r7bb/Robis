/**
 * Self check-in at a meeting (organization mode): the chair opens it and
 * shows a short code to the room, and each person there types it to mark
 * themselves present, instead of the chair ticking forty names. Only a
 * hash of the code is kept, so the chair sees it once, when it is made;
 * opening again makes a new one. The limits live here, for the API and
 * the web app.
 */

/** The letters and digits a code is made of: none of 0 and O, or 1, I and L, to tell apart. */
export const CHECK_IN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CHECK_IN_CODE_LENGTH = 6;
/** How long a code works once check-in opens: a long meeting, with room to spare. */
export const CHECK_IN_OPEN_MS = 3 * 60 * 60_000;
/** Wrong codes one person may type for one meeting while `CHECK_IN_OPEN_MS` runs. */
export const CHECK_IN_WRONG_CODES_ALLOWED = 5;
/** The most characters a typed code may have before it is normalised: spaces and dashes included. */
export const CHECK_IN_TYPED_MAX = 20;

/** A code as typed: capitals, with spaces and dashes left out. */
export const normaliseCheckInCode = (typed: string) => typed.toUpperCase().replace(/[\s-]/g, '');

/** Whether a code, once normalised, has a code's shape. */
export function isCheckInCode(code: string): boolean {
  if (code.length !== CHECK_IN_CODE_LENGTH) return false;
  return [...code].every((char) => CHECK_IN_CODE_ALPHABET.includes(char));
}

/** A code as it is shown to the room: in two halves, easier to read across a hall. */
export function checkInCodeShown(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
}
