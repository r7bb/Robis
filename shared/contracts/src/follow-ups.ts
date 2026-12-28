/**
 * Follow-ups in meeting notes: a checklist line ("- [ ] Send the budget"),
 * or one starting TODO, Action or Follow-up. Each can become an issue; once
 * made, its line is ticked and ends with the issue's key in brackets, so it
 * reads as done and is never made twice. Lines are counted from 0.
 */

export type FollowUp = { line: number; text: string; done: boolean; key: string | null };

/** The most a meeting's notes may hold. */
export const MEETING_NOTES_MAX_LENGTH = 20_000;

const CHECKLIST = /^\s*[-*]\s*\[( |x|X)\]\s+(.+?)\s*$/;
const LABELLED = /^\s*(?:todo|action|follow[- ]?up)\s*:\s*(.+?)\s*$/i;
/** Keys in brackets at the end of a line, and one of them. */
const TRAILING_KEYS = /(?:\s*\([A-Za-z][A-Za-z0-9]{0,9}-\d{1,9}\))+\s*$/;
const ONE_KEY = /\(([A-Za-z][A-Za-z0-9]{0,9}-\d{1,9})\)/g;
/** A decision's mark, exactly as Record decision writes it. */
const DECISION_MARK = /^DEC-\d{1,9}$/;

/** A line's words, and the issue key and decision key at its end, if any. */
type LineMarks = { body: string; issueKey: string | null; decisionKey: string | null };

/**
 * The keys at the end of a line: an issue's, as Make an issue writes it,
 * then a decision's, as Record decision adds it. A `(DEC-n)` is the
 * decision's only when it is the last key, written in capitals; anything
 * before it, or a last key that is not one, is the issue's. So an issue
 * on a board keyed DEC (made before the key was kept for decisions) reads
 * as the issue's once a decision's mark follows it; alone, its line is
 * ticked, so it is never offered as an issue again.
 */
export function lineMarks(text: string): LineMarks {
  const tail = TRAILING_KEYS.exec(text);
  if (!tail) return { body: text.trim(), issueKey: null, decisionKey: null };
  const keys = [...tail[0].matchAll(ONE_KEY)].map((match) => match[1]!);
  const last = keys.at(-1)!;
  const decisionKey = DECISION_MARK.test(last) ? last : null;
  const issueKey = (decisionKey ? keys.at(-2) : last)?.toUpperCase() ?? null;
  return { body: text.slice(0, tail.index).trim(), issueKey, decisionKey };
}

function read(raw: string, line: number): FollowUp | null {
  const checked = CHECKLIST.exec(raw);
  const labelled = checked ? null : LABELLED.exec(raw);
  const body = checked?.[2] ?? labelled?.[1];
  if (!body) return null;
  const { body: text, issueKey: key } = lineMarks(body);
  if (!text) return null;
  const ticked = checked ? checked[1]!.toLowerCase() === 'x' : false;
  return { line, text, done: ticked || key !== null, key };
}

/** Every follow-up in the notes, in order. */
export function followUpsIn(notes: string): FollowUp[] {
  return notes.split('\n').flatMap((raw, line) => read(raw, line) ?? []);
}

/** The notes with one follow-up ticked and its issue's key added; unchanged otherwise. */
export function markFollowUp(notes: string, line: number, key: string): string {
  const lines = notes.split('\n');
  const found = lines[line] === undefined ? null : read(lines[line]!, line);
  if (!found) return notes;
  // A decision recorded from the line keeps its mark after the issue's key.
  const { decisionKey } = lineMarks(lines[line]!);
  const decided = decisionKey ? ` (${decisionKey})` : '';
  return lines
    .map((raw, at) => (at === line ? `- [x] ${found.text} (${key})${decided}` : raw))
    .join('\n');
}
