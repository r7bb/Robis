import { dateFormat, formatClock, formatTagInUse } from '../../lib/i18n/format.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { Vars } from '../../lib/i18n/translate.ts';
import { type KnownField, knownGroups } from './rewind-model.ts';

/**
 * Rewind's sentences (R5): the moment said in the reader's language, what
 * the record knows of the board then, and why it could not verify.
 */

type Words = (key: MessageKey, vars?: Vars) => string;

const sameYear = (at: Date, now: Date) => at.getFullYear() === now.getFullYear();

/**
 * "Tue 15 Dec, 16:12" or "Tue, Dec 15, 4:12 PM", with the year when it is
 * not this one. The day and the time are written apart and joined with a
 * comma, as some languages' own joining ("at") reads oddly on a banner.
 */
export function momentLine(at: number | string | Date, now = new Date()): string {
  const when = new Date(at);
  const day = dateFormat({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear(when, now) ? {} : { year: 'numeric' }),
  }).format(when);
  return `${day}, ${formatClock(when)}`;
}

/** A day on the reader's clock, for grouping fields first recorded the same day. */
const localDay = (at: string) => {
  const when = new Date(at);
  return `${when.getFullYear()}-${when.getMonth()}-${when.getDate()}`;
};

/** "4 Jan", or "4 Jan 2025" in another year. */
function shortDay(at: string, now: Date): string {
  const when = new Date(at);
  return dateFormat({
    day: 'numeric',
    month: 'short',
    ...(sameYear(when, now) ? {} : { year: 'numeric' }),
  }).format(when);
}

const FIELD_WORD: Record<KnownField, MessageKey> = {
  status: 'rewind.field.status',
  title: 'rewind.field.title',
  assigneeId: 'rewind.field.assigneeId',
  priority: 'rewind.field.priority',
  labels: 'rewind.field.labels',
  dueOn: 'rewind.field.dueOn',
};

function fieldList(fields: readonly KnownField[], t: Words): string {
  const words = fields.map((field) => t(FIELD_WORD[field]));
  return new Intl.ListFormat(formatTagInUse(), { type: 'conjunction' }).format(words);
}

/**
 * What the record knows, said plainly: "Columns and titles from the
 * beginning; owners and priorities from 4 Jan; labels and due days not
 * recorded then". Empty when nothing is known, as before the board's
 * first event.
 */
export function knownLine(
  knownFrom: Partial<Record<KnownField, string>>,
  t: Words,
  now = new Date(),
): string {
  const { groups, unknown } = knownGroups(knownFrom, localDay);
  if (groups.length === 0) return '';
  const parts = groups.map((group) =>
    group.from === null
      ? t('rewind.known.fromStart', { fields: fieldList(group.fields, t) })
      : t('rewind.known.from', {
          fields: fieldList(group.fields, t),
          date: shortDay(group.from, now),
        }),
  );
  if (unknown.length > 0) parts.push(t('rewind.known.unknown', { fields: fieldList(unknown, t) }));
  const line = parts.join('; ');
  return `${line.charAt(0).toLocaleUpperCase(formatTagInUse())}${line.slice(1)}.`;
}

const BROKEN: Record<string, MessageKey> = {
  missing: 'rewind.broken.missing',
  altered: 'rewind.broken.altered',
  relinked: 'rewind.broken.relinked',
  unverifiable: 'rewind.broken.unverifiable',
  downgraded: 'rewind.broken.downgraded',
  unsigned: 'rewind.broken.unsigned',
  truncated: 'rewind.broken.truncated',
};

/** The same, for a break whose event is not shown to this reader: no number. */
const BROKEN_UNNAMED: Record<string, MessageKey> = {
  missing: 'rewind.brokenAnon.missing',
  altered: 'rewind.brokenAnon.altered',
  relinked: 'rewind.brokenAnon.relinked',
  unverifiable: 'rewind.brokenAnon.unverifiable',
  downgraded: 'rewind.brokenAnon.downgraded',
  unsigned: 'rewind.broken.unsigned',
  truncated: 'rewind.broken.truncated',
};

/**
 * Why the record did not verify, in plain words: naming the event when the
 * reader is shown which one (readers of the audit trail, or one of this
 * board's own), and with no number at all when not.
 */
export function brokenLine(broken: { seq: number | null; reason: string }, t: Words): string {
  if (broken.seq === null) {
    return t(BROKEN_UNNAMED[broken.reason] ?? 'rewind.brokenAnon.other');
  }
  return t(BROKEN[broken.reason] ?? 'rewind.broken.other', { seq: broken.seq });
}
