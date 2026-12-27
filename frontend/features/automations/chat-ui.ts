import { ApiError } from '../../lib/api.ts';

/** What the Slack and Discord settings share: a board to choose, a field's look, an error's words. */

/** A board to choose; an archived one takes no new issues. */
export type Board = { id: string; name: string; archived?: boolean };

export const FIELD =
  'w-full rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** The server's reason, or a plain one in the reader's language. */
export const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;
