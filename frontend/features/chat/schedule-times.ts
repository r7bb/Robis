/**
 * When to send a message later, as offered beside Send: the moments people
 * pick most, on the reader's own clock, and the words for a chosen time.
 */

const HOUR_MS = 60 * 60 * 1000;
/** A working morning starts at nine. */
const MORNING_HOUR = 9;

export type ScheduleChoice = { label: string; at: Date };

/** In an hour; tomorrow at nine; and next Monday at nine, unless tomorrow is Monday. */
export function scheduleChoices(now: Date): ScheduleChoice[] {
  const day = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, MORNING_HOUR);
  // Days to the coming Monday: from a Sunday it is tomorrow, from a Monday a week.
  const toMonday = (8 - now.getDay()) % 7 || 7;
  const choices: ScheduleChoice[] = [
    { label: 'In 1 hour', at: new Date(now.getTime() + HOUR_MS) },
    { label: 'Tomorrow at 9:00', at: day(1) },
  ];
  if (toMonday !== 1) choices.push({ label: 'Monday at 9:00', at: day(toMonday) });
  return choices;
}

/** A `datetime-local` value for a moment, on the local clock: `2026-12-09T14:30`. */
export function localInputValue(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** "Sends today at 15:30", "Sends tomorrow at 09:00", "Sends Mon 14 Dec at 09:00". */
export function sendsLine(at: string | Date, now: Date, locale?: string): string {
  const when = new Date(at);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(when) - startOf(now)) / (24 * HOUR_MS));
  const time = when.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  if (days === 0) return `Sends today at ${time}`;
  if (days === 1) return `Sends tomorrow at ${time}`;
  const date = when.toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `Sends ${date} at ${time}`;
}
