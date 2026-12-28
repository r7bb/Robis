import { DECISION_STATEMENT_MAX, DECISION_TITLE_MAX } from './decisions.ts';
import { lineMarks } from './follow-ups.ts';

/**
 * Recording a decision from a meeting's notes. The line the caret is on,
 * or the words selected, start the decision; once it is made, the line
 * ends with its key in brackets, as a follow-up's line ends with its
 * issue's key, so the notes show what was recorded and it is not made
 * twice. Lines are counted from 0.
 */

/** The line a decision starts from, and the words it is prefilled with. */
export type DecisionLine = {
  /** The line that is marked once the decision is made: the selection's last. */
  line: number;
  /** That line as written, to find it again if the notes moved meanwhile. */
  raw: string;
  title: string;
  statement: string;
  /** A decision key the line already carries, as `DEC-3`. */
  key: string | null;
};

/** A bullet, a checkbox or a number in front of a line. */
const LEAD = /^\s*(?:[-*+]\s*(?:\[[ xX]\]\s*)?|\d{1,3}[.)]\s+)?/;
/** A label saying what the line is: `Decision:`, `Decided:`, `Agreed:`. */
const LABEL = /^(?:decision|decided|agreed|todo|action|follow[- ]?up)\s*:\s*/i;
/** A line's words without its bullet, label or keys. */
function wordsOf(raw: string): string {
  return lineMarks(raw.replace(LEAD, '').replace(LABEL, '')).body;
}

/** Cut to `max` characters at most, ending with an ellipsis when cut. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

/** The line holding character `offset`, counted from 0. */
function lineOf(notes: string, offset: number): number {
  let line = 0;
  const end = Math.min(Math.max(offset, 0), notes.length);
  for (let at = 0; at < end; at += 1) if (notes[at] === '\n') line += 1;
  return line;
}

/**
 * The decision a selection (`start` to `end`) or the caret's line starts:
 * its words without bullets, labels or keys, the title cut to fit, or null
 * when there are no words to record.
 */
export function decisionLineAt(notes: string, start: number, end: number): DecisionLine | null {
  const [from, to] = start <= end ? [start, end] : [end, start];
  const lines = notes.split('\n');
  // A selection ending just after a line break ends on the line before it.
  const last = from < to && notes[to - 1] === '\n' ? to - 1 : to;
  const line = lineOf(notes, last);
  const raw = lines[line] ?? '';
  const chosen = from === to ? raw : notes.slice(from, to);
  const words = chosen
    .split('\n')
    .map(wordsOf)
    .filter((part) => part !== '')
    .join(' ');
  if (!words) return null;
  return {
    line,
    raw,
    title: cut(words, DECISION_TITLE_MAX),
    statement: cut(words, DECISION_STATEMENT_MAX),
    key: lineMarks(raw).decisionKey,
  };
}

/**
 * Where a line is now: where it was, or if the notes moved since, the
 * identical line nearest that place; -1 when it is gone.
 */
function lineNow(lines: readonly string[], at: { line: number; raw: string }): number {
  if (lines[at.line] === at.raw) return at.line;
  let nearest = -1;
  lines.forEach((text, index) => {
    if (text !== at.raw) return;
    if (nearest < 0 || Math.abs(index - at.line) < Math.abs(nearest - at.line)) nearest = index;
  });
  return nearest;
}

/**
 * The notes with a decision's key at the end of its line. The line is
 * looked for where it was and, if the notes moved since, where it went;
 * notes without it, or a line already marked with the key, come back as they were.
 */
export function markDecisionLine(
  notes: string,
  at: { line: number; raw: string },
  key: string,
): string {
  const lines = notes.split('\n');
  const index = lineNow(lines, at);
  if (index < 0) return notes;
  if (lineMarks(lines[index]!).decisionKey === key) return notes;
  return lines.map((text, i) => (i === index ? `${text.trimEnd()} (${key})` : text)).join('\n');
}
