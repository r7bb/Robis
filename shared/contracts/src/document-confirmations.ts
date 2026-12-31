import { csvCell } from './csv.ts';

/**
 * Read and confirm: asking people to confirm they have read a published
 * document, a round at a time. Each round is tied to the text as it read
 * when asked (a sha256 of it); each confirmation records the text it was
 * for. Kept here so the API, the web app and the tests agree.
 */

/** The most people one round asks by name. */
export const DOCUMENT_CONFIRM_PEOPLE_MAX = 500;

/** Asks, confirmations, reminders and closes one person makes in a minute. */
export const DOCUMENT_CONFIRM_WRITES_PER_MINUTE = 30;

/** How long after a reminder the next may be sent: a day. */
export const DOCUMENT_CONFIRM_REMIND_GAP_MS = 24 * 60 * 60 * 1000;

/** How many characters of a version's hash are shown: enough to tell two apart. */
export const DOCUMENT_VERSION_SHOWN = 12;

/** The most rounds Your day lists. */
export const MY_CONFIRMS_SHOWN = 20;

/** A version's hash as people read it: its first characters. */
export function versionLabel(hash: string): string {
  return hash.slice(0, DOCUMENT_VERSION_SHOWN);
}

/** How a round stands: how many of those counted have confirmed. */
export function confirmProgress(people: readonly { confirmedAt: unknown }[]): {
  confirmed: number;
  total: number;
  waiting: number;
} {
  const confirmed = people.filter((person) => person.confirmedAt !== null).length;
  return { confirmed, total: people.length, waiting: people.length - confirmed };
}

/** Whether a reminder may go now: never sent, or the last one a day or more ago. */
export function mayRemind(lastRemindedAt: Date | string | null, now: Date): boolean {
  if (lastRemindedAt === null) return true;
  const last = new Date(lastRemindedAt).getTime();
  return now.getTime() - last >= DOCUMENT_CONFIRM_REMIND_GAP_MS;
}

/** A document still to confirm, for Your day. */
export type ToConfirm = { dueOn: string | null; askedAt: Date | string; title: string };

/**
 * Your day's order: the soonest due day first, those with no day after
 * every dated one, and among equals the longest asked first.
 */
export function toConfirmOrder<T extends ToConfirm>(list: readonly T[]): T[] {
  const asked = (item: T) => new Date(item.askedAt).getTime();
  return [...list].sort((a, b) => {
    if (a.dueOn !== b.dueOn) {
      if (a.dueOn === null) return 1;
      if (b.dueOn === null) return -1;
      return a.dueOn < b.dueOn ? -1 : 1;
    }
    return asked(a) - asked(b) || a.title.localeCompare(b.title);
  });
}

/** A row of a round's CSV: one person asked. */
export type ConfirmCsvRow = {
  name: string;
  username: string;
  confirmedAt: Date | string | null;
  confirmedHash: string | null;
};

const CSV_HEADER = ['Name', 'Username', 'Confirmed at', 'Version'];

/**
 * A round as CSV: who was asked, when each confirmed (an ISO time, empty
 * if not yet), and the first characters of the version they confirmed. A
 * cell that would be a formula is kept as text.
 */
export function confirmationsCsv(rows: readonly ConfirmCsvRow[]): string {
  const lines = rows.map((row) => [
    row.name,
    row.username,
    row.confirmedAt === null ? '' : new Date(row.confirmedAt).toISOString(),
    row.confirmedHash === null ? '' : versionLabel(row.confirmedHash),
  ]);
  return `${[CSV_HEADER, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
