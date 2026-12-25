/**
 * What the sandbox screens say: when a sandbox ends, in the visitor's own
 * words of time, and what one holds and cannot do.
 */

const HOUR_MS = 3_600_000;

/** "at 14:05 tomorrow", "at 09:30 today", or "in a few minutes" when it is nearly over. */
export function endsAt(until: Date, now: Date, locale?: string): string {
  const left = until.getTime() - now.getTime();
  if (left <= 0) return 'now';
  if (left < HOUR_MS / 4) return 'in a few minutes';
  const time = until.toLocaleTimeString(locale ?? 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const sameDay = until.toDateString() === now.toDateString();
  return `at ${time} ${sameDay ? 'today' : 'tomorrow'}`;
}

/**
 * What the banner says before when the sandbox goes: in full where there is
 * room, and on a phone in fewer words, so the banner keeps to two lines.
 */
export const SANDBOX_NOTE = {
  full: 'You are trying Robis. This sandbox and everything in it is removed',
  short: 'You are trying Robis. It is removed',
} as const;

/** What a sandbox comes with, in order, for the page that starts one. */
export const SANDBOX_HOLDS = [
  'A demo workspace already in use: a board, a cycle, a release, a document, a channel and a meeting',
  'Everything you change is yours to try: move cards, write, chat, plan',
  'Nothing reaches anyone else, and no address or password is asked for',
] as const;
