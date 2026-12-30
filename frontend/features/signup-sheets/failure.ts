import { ApiError } from '../../lib/api.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/** The refusals the sign-up sheets explain in words; anything else is "not saved". */
const SAID: Readonly<Record<string, MessageKey>> = {
  sheet_closed: 'signups.error.sheet_closed',
  day_passed: 'signups.error.day_passed',
  already_signed_up: 'signups.error.already_signed_up',
  overlap: 'signups.error.overlap',
  overlap_held: 'signups.error.overlap_held',
  has_signups: 'signups.error.has_signups',
  shift_has_signups: 'signups.error.shift_has_signups',
  spots_below_taken: 'signups.error.spots_below_taken',
  not_yet: 'signups.error.not_yet',
  too_many: 'signups.error.too_many',
  credited: 'signups.error.credited',
};

/** What to say about a failed write: why the server refused it, or that it was not saved. */
export function failureKey(error: unknown): MessageKey {
  const said = error instanceof ApiError ? SAID[error.code] : undefined;
  return said ?? 'signups.error.failed';
}
