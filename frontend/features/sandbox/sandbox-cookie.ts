/**
 * A note in a cookie that this browser is in a visitor's sandbox, read by
 * the server so the sandbox's banner has its room from the first paint
 * instead of pushing the page down when it arrives. Only that it is a
 * sandbox, nothing about who: set on starting one, cleared on ending it or
 * on finding the account is not one.
 */

export const SANDBOX_COOKIE = 'robis-sandbox';
/** A sandbox lasts a day, and so does the note. */
const A_DAY_S = 86_400;

/** The `document.cookie` assignment that sets or clears the note. */
export function sandboxCookie(on: boolean): string {
  return on
    ? `${SANDBOX_COOKIE}=1; path=/; max-age=${A_DAY_S}; samesite=lax`
    : `${SANDBOX_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

/** Whether the cookie's value says this is a sandbox. */
export function saysSandbox(value: string | undefined): boolean {
  return value === '1';
}

/** Sets or clears the note in this browser. */
export function noteSandbox(on: boolean): void {
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser Robis supports (Firefox lacks it), and this is one plain flag
  document.cookie = sandboxCookie(on);
}
