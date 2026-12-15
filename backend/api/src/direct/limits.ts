import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Rate limits every direct route without one of its own shares, per
 * person, as the rest of the API's reads and settings are: generous for a
 * person with a few tabs open, short of a script walking every id.
 */

/** Reads a minute: the list, a conversation, its messages and pins, your blocks. */
const READS_PER_MINUTE = 120;
/** Marking read a minute: once per message arriving in an open conversation. */
const READ_MARKS_PER_MINUTE = 120;
/** Settings a minute: leaving, muting, blocking and their undoing. */
const SETTINGS_PER_MINUTE = 30;
const MINUTE_MS = 60_000;

export const directReadLimit = () =>
  rateLimit({ name: 'direct-reads', limit: READS_PER_MINUTE, windowMs: MINUTE_MS });

export const directReadMarkLimit = () =>
  rateLimit({ name: 'direct-read-marks', limit: READ_MARKS_PER_MINUTE, windowMs: MINUTE_MS });

export const directSettingLimit = () =>
  rateLimit({ name: 'direct-settings', limit: SETTINGS_PER_MINUTE, windowMs: MINUTE_MS });
