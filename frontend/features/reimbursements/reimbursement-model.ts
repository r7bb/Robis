import type { ReimbursementState } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * Reimbursement requests' words without React (organization mode): where
 * a request stands, said plainly ("With the Treasurer since Tuesday"), a
 * day as people say it, and what a filter or a download is called. The
 * days are calendar days, YYYY-MM-DD, so a test can fix the clock.
 */

const TAGS: Record<Locale, string> = { en: 'en-GB', es: 'es' };
const DAY_MS = 86_400_000;
/** Within this many days, a day is said by its weekday: "since Tuesday". */
const WEEKDAY_SPAN = 6;

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** A day as people say it: "3 January", with its year when it is not this year's. */
export function dayWords(day: string, today: string, locale: Locale = 'en'): string {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(TAGS[locale], {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** Since when, said the short way: "today", "Tuesday" within the week, else "3 January". */
export function sinceWords(day: string, today: string, locale: Locale = 'en'): string {
  const ago = daysBetween(day, today);
  if (ago <= 0) return translate(locale, 'reimburse.since.today');
  if (ago <= WEEKDAY_SPAN) {
    const weekday = new Intl.DateTimeFormat(TAGS[locale], {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${day}T00:00:00Z`));
    return translate(locale, 'reimburse.since.weekday', { weekday });
  }
  return translate(locale, 'reimburse.since.day', { day: dayWords(day, today, locale) });
}

/** A request as its status line needs it. */
export type StatusFacts = {
  state: ReimbursementState;
  waitingOn: { seatName: string; sinceDay: string } | null;
  paidOn: string | null;
  requesterName: string | null;
};

/**
 * Where a request stands, in one line, for its requester (`mine`) or
 * anyone else: "With the Treasurer since Tuesday", "Sent back to you",
 * "Approved, waiting to be paid", "Paid on 3 January".
 */
export function statusLine(
  facts: StatusFacts,
  asked: { mine: boolean; today: string; locale?: Locale },
): string {
  const { mine, today, locale = 'en' } = asked;
  switch (facts.state) {
    case 'draft':
      return translate(locale, 'reimburse.status.draft');
    case 'submitted':
      return facts.waitingOn
        ? translate(locale, 'reimburse.status.with', {
            seat: facts.waitingOn.seatName,
            since: sinceWords(facts.waitingOn.sinceDay, today, locale),
          })
        : translate(locale, 'reimburse.status.submitted');
    case 'sent_back':
      return mine
        ? translate(locale, 'reimburse.status.sentBackYou')
        : translate(locale, 'reimburse.status.sentBackTo', {
            name: facts.requesterName ?? translate(locale, 'reimburse.formerMember'),
          });
    case 'approved':
      return translate(locale, 'reimburse.status.approved');
    case 'paid':
      return facts.paidOn
        ? translate(locale, 'reimburse.status.paidOn', {
            day: dayWords(facts.paidOn, today, locale),
          })
        : translate(locale, 'reimburse.status.paid');
    case 'withdrawn':
      return translate(locale, 'reimburse.status.withdrawn');
  }
}

/** A status by name, for the filter. */
export const STATE_LABELS: Record<ReimbursementState, MessageKey> = {
  draft: 'reimburse.state.draft',
  submitted: 'reimburse.state.submitted',
  sent_back: 'reimburse.state.sent_back',
  approved: 'reimburse.state.approved',
  paid: 'reimburse.state.paid',
  withdrawn: 'reimburse.state.withdrawn',
};

/** The browser's own calendar day of a moment, YYYY-MM-DD. */
export function localDayOf(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** The day after `day`: the latest a day spent may be, wherever the server's day begins. */
export function dayAfter(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

/** The biggest receipt the server takes, as for any attachment: 8 MB. */
export const RECEIPT_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Whether a picked file can be a receipt: an image (one too large is
 * redrawn smaller before it is sent) or a PDF within the size.
 */
export function receiptProblem(file: { type: string; size: number }): MessageKey | null {
  if (file.type.startsWith('image/')) return null;
  if (file.type !== 'application/pdf') return 'reimburse.form.receiptType';
  return file.size > RECEIPT_MAX_BYTES ? 'reimburse.form.receiptSize' : null;
}

type PickedFile = { name: string; size: number; lastModified: number };

/**
 * The receipts picked so far with those just picked: a second pick adds
 * to the first, and a file already in the list (same name, size and day)
 * is not added again. A new list; the one given is left as it was.
 */
export function addReceipts<F extends PickedFile>(
  current: readonly F[],
  picked: readonly F[],
): F[] {
  const key = (file: PickedFile) => JSON.stringify([file.name, file.size, file.lastModified]);
  const seen = new Set(current.map(key));
  const added = picked.filter((file) => {
    if (seen.has(key(file))) return false;
    seen.add(key(file));
    return true;
  });
  return [...current, ...added];
}
