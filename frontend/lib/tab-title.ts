/**
 * The words in a tab. Kept apart from the hook in `page-title.ts`, which
 * runs in the browser, so pages rendered on the server can name their tab
 * the same way through their metadata.
 */

/** What every tab ends with, and all it says where a page names nothing of its own. */
export const APP_TITLE = 'Robis';

/** Longer than this, a part is cut: a tab has room for little. */
const PART_MAX = 60;

/**
 * A tab's title: what the page is about first, then Robis, so a row of tabs
 * and the browser's history tell pages apart ("REL-4 Fix the login · Robis").
 * Blank parts are left out; a long one is cut with an ellipsis.
 */
export function pageTitle(...parts: readonly (string | null | undefined)[]): string {
  const named = parts
    .map((part) => (part ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((part) => (part.length > PART_MAX ? `${part.slice(0, PART_MAX - 1)}…` : part));
  return [...named, APP_TITLE].join(' · ');
}

/**
 * Why a page could not open its thing, as a tab's part: the words the page
 * shows, without the full stop that ends them ("Meeting not found").
 */
export function errorReason(message: string): string {
  return message.trim().replace(/\.$/, '');
}

/** Public pages that run in the browser, named from their layout. "Robis" alone is the landing's. */
export const HOW_IT_WORKS_TITLE = pageTitle('How it works');
export const ACCESSIBILITY_TITLE = pageTitle('Accessibility');
export const WHATS_NEW_TITLE = pageTitle('What’s new');
export const FINISH_SIGNUP_TITLE = pageTitle('Finish signing up');
export const TRY_TITLE = pageTitle('Try it');

type Door = 'login' | 'register';

/** The sign-in page also creates accounts, and its tab says which it is showing. */
export function doorTitle(door: Door): string {
  return pageTitle(door === 'login' ? 'Sign in' : 'Create an account');
}
