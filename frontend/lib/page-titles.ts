/**
 * What a public page's tab says. Its own name comes first, so open tabs,
 * history and bookmarks tell the pages apart; "Robis" alone is left to the
 * landing, where it is the page's name.
 */
const SITE = 'Robis';

function named(page: string): string {
  return `${page} · ${SITE}`;
}

export const HOW_IT_WORKS_TITLE = named('How it works');
export const WHATS_NEW_TITLE = named('What’s new');
export const FINISH_SIGNUP_TITLE = named('Finish signing up');

type Door = 'login' | 'register';

/** The sign-in page also creates accounts, and its tab says which it is showing. */
export function doorTitle(door: Door): string {
  return named(door === 'login' ? 'Sign in' : 'Create an account');
}
