import { createHash } from 'node:crypto';
import type { ImportedIssue, ImportProblem } from './model.ts';
import { dayFrom, PROBLEMS_KEPT, priorityFrom, sourceKey, statusFrom } from './model.ts';

/**
 * Issues from a CSV file (C6). The first row names the columns, in any
 * order and any case: `title` (needed), `description` or `body`, `status`
 * or `state`, `priority`, `labels` or `tags` (split on commas, semicolons
 * or bars), and `id`, `key` or `number` for the row's identity in the
 * source. Without an id, a row is known by its title and description, so a
 * rerun of the same file still creates nothing new.
 *
 * A Linear or Jira CSV export reads as it is: Jira's `Summary`, `Issue
 * key`, `Status Category`, its repeated `Labels` and `Comment` columns and
 * `Due date` (as a day), and Linear's `Title`, `ID`, `Status`, `Priority`
 * (`No priority` is none), `Labels` and `Due Date`.
 */

/** A field up to the next comma or line break, from `start`; and where it stopped. */
function plainField(source: string, start: number): [string, number] {
  let i = start;
  while (i < source.length && source[i] !== ',' && source[i] !== '\n' && source[i] !== '\r') i++;
  return [source.slice(start, i), i];
}

/** A quoted field from its opening quote: commas, line breaks and "" inside it are text. */
function quotedField(source: string, start: number): [string, number] {
  let field = '';
  let i = start + 1;
  while (i < source.length) {
    if (source[i] === '"' && source[i + 1] === '"') {
      field += '"';
      i += 2;
    } else if (source[i] === '"') {
      const [rest, next] = plainField(source, i + 1);
      return [field + rest, next];
    } else {
      field += source[i];
      i++;
    }
  }
  return [field, i];
}

/** RFC 4180 rows: quoted fields may hold commas, quotes ("") and line breaks. */
export function parseCsv(text: string): string[][] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;
  while (i < source.length) {
    const [field, next] = source[i] === '"' ? quotedField(source, i) : plainField(source, i);
    row.push(field);
    i = next;
    if (source[i] === ',') {
      i++;
      if (i === source.length) row.push('');
      continue;
    }
    rows.push(row);
    row = [];
    i += source[i] === '\r' && source[i + 1] === '\n' ? 2 : 1;
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

const COLUMNS = {
  title: ['title', 'summary', 'name'],
  description: ['description', 'body', 'details'],
  status: ['status', 'state'],
  statusCategory: ['status category'],
  priority: ['priority'],
  id: ['id', 'key', 'number', 'issue key', 'issue id'],
  due: ['due date', 'due', 'due on', 'duedate'],
} as const;
/** Columns a tracker's export repeats, one value each: every one of them is read. */
const REPEATED = {
  labels: ['labels', 'label', 'tags'],
  comments: ['comment', 'comments'],
} as const;
/** Comments kept a row, its first ones. */
const COMMENTS_PER_ROW = 50;

function columnIndex(header: string[], names: readonly string[]): number {
  return header.findIndex((cell) => names.includes(cell.trim().toLowerCase()));
}

function columnIndexes(header: string[], names: readonly string[]): number[] {
  return header.flatMap((cell, i) => (names.includes(cell.trim().toLowerCase()) ? [i] : []));
}

/**
 * A comment from a CSV cell. Jira writes each as `when;who;what` (who as an
 * account id, not a name): kept as what was said, with the day it was.
 */
export function csvComment(cell: string): string {
  const jira = /^(\d{1,4}[/.-][A-Za-z0-9]{1,9}[/.-]\d{2,4}[^;\n]*);([^;\n]+);([\s\S]+)$/.exec(cell);
  if (!jira) return cell;
  return `Originally on ${jira[1]!.trim()}\n\n${jira[3]!.trim()}`;
}

const keyOf = (title: string, description: string) =>
  createHash('sha256').update(`${title}\n${description}`).digest('base64url').slice(0, 32);

export function csvIssues(text: string): { issues: ImportedIssue[]; problems: ImportProblem[] } {
  const [header, ...rows] = parseCsv(text);
  if (!header) return { issues: [], problems: [{ row: 1, reason: 'The file is empty' }] };
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([field, names]) => [field, columnIndex(header, names)]),
  ) as Record<keyof typeof COLUMNS, number>;
  const every = Object.fromEntries(
    Object.entries(REPEATED).map(([field, names]) => [field, columnIndexes(header, names)]),
  ) as Record<keyof typeof REPEATED, number[]>;
  if (at.title < 0) {
    return { issues: [], problems: [{ row: 1, reason: 'No title column in the first row' }] };
  }
  const cell = (row: string[], index: number) => (index < 0 ? '' : (row[index] ?? '').trim());
  const issues: ImportedIssue[] = [];
  const problems: ImportProblem[] = [];
  for (const [i, row] of rows.entries()) {
    const title = cell(row, at.title);
    const description = cell(row, at.description);
    if (!title) {
      if (problems.length < PROBLEMS_KEPT) problems.push({ row: i + 2, reason: 'No title' });
      continue;
    }
    const id = cell(row, at.id);
    const category = cell(row, at.statusCategory);
    const due = dayFrom(cell(row, at.due));
    issues.push({
      key: sourceKey('csv', id || keyOf(title, description)),
      title,
      description: description || null,
      status: statusFrom(category || cell(row, at.status)),
      priority: priorityFrom(cell(row, at.priority)),
      labels: every.labels
        .flatMap((index) => cell(row, index).split(/[,;|]/))
        .map((name) => ({ name: name.trim(), colour: null }))
        .filter((label) => label.name),
      comments: every.comments
        .map((index) => cell(row, index))
        .filter(Boolean)
        .slice(0, COMMENTS_PER_ROW)
        .map(csvComment),
      ...(due ? { dueOn: due } : {}),
    });
  }
  return { issues, problems };
}
