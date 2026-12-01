import { durationText } from '@robis/shared';

/**
 * Time logged on a board as CSV, for a spreadsheet or an invoice: one row
 * an entry, with hours as a number so a spreadsheet can sum them. A cell
 * that a spreadsheet would read as a formula (it starts with =, +, - or @)
 * is kept as text, so a title cannot run anything when the file is opened.
 */

type Entry = {
  spentOn: string;
  userName: string;
  issueKey: string;
  issueTitle: string;
  minutes: number;
  note: string | null;
};

const HEADER = ['Day', 'Person', 'Issue', 'Title', 'Minutes', 'Hours', 'Duration', 'Note'];

/** One cell: quoted when it must be, and never a formula. */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function timeCsv(entries: readonly Entry[]): string {
  const rows = entries.map((entry) => [
    entry.spentOn,
    entry.userName,
    entry.issueKey,
    entry.issueTitle,
    entry.minutes,
    (entry.minutes / 60).toFixed(2),
    durationText(entry.minutes),
    entry.note ?? '',
  ]);
  return `${[HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** The days an export covers, on the asker's calendar: this month, last month, or the last 30 days. */
export function exportRange(
  span: 'this-month' | 'last-month' | 'last-30',
  today: string,
): { from: string; to: string } {
  const [year, month] = today.split('-').map(Number) as [number, number];
  const pad = (n: number) => String(n).padStart(2, '0');
  if (span === 'this-month') return { from: `${year}-${pad(month)}-01`, to: today };
  if (span === 'last-month') {
    const y = month === 1 ? year - 1 : year;
    const m = month === 1 ? 12 : month - 1;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}` };
  }
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 29 * 24 * 60 * 60 * 1000);
  return { from: from.toISOString().slice(0, 10), to: today };
}
