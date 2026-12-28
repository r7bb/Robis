/**
 * A course roster pasted or uploaded as CSV, to form teams from. It holds
 * names and email addresses, so it is kept only until the teams are made.
 *
 * The format, one person per line after a header line:
 *
 *   name,email,skills,free
 *   Ada Lovelace,ada@example.edu,design;python,Mon 9-12;Wed 14-17
 *
 * `name` and `email` are needed; `skills` and `free` may be left out or
 * empty. Skills are a semicolon list. Free times are a semicolon list of a
 * weekday (Mon Tue Wed Thu Fri Sat Sun) and whole hours from 0 to 24, the
 * end not included, on one clock everyone in the course shares. Any other
 * column is not read at all, and is named back so the instructor knows.
 * No React and no database here.
 */

/** People one roster holds at most. */
export const ROSTER_MAX = 400;
/** The text of a roster at most, in characters. */
export const ROSTER_TEXT_MAX = 200_000;
export const ROSTER_NAME_MAX = 120;
export const ROSTER_SKILLS_MAX = 12;
export const ROSTER_SKILL_MAX = 40;
export const HOURS_IN_WEEK = 168;

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** The columns read; nothing else in a roster ever is. */
export const ROSTER_COLUMNS = ['name', 'email', 'skills', 'free'] as const;

export type RosterPerson = {
  /** The line of the file it came from, the header being line 1. */
  line: number;
  name: string;
  /** Lower case. */
  email: string;
  /** Lower case, each once, in the order given. */
  skills: string[];
  /** Hours of the week free, 0 (Monday 0:00) to 167, each once, in order. */
  free: number[];
};

export const ROSTER_PROBLEMS = [
  'no_header',
  'no_name_column',
  'no_email_column',
  'too_long',
  'too_many_people',
  'missing_name',
  'name_too_long',
  'bad_email',
  'duplicate_email',
  'too_many_skills',
  'skill_too_long',
  'bad_free',
  /** An address of one of the course's own instructors: a student's place is not theirs. */
  'instructor_email',
  'bad_quotes',
] as const;
export type RosterProblem = { line: number; problem: (typeof ROSTER_PROBLEMS)[number] };

export type ParsedRoster = {
  people: RosterPerson[];
  problems: RosterProblem[];
  /** Header names of columns that were not read. */
  ignored: string[];
};

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const FREE_PART = /^([a-z]{3})[a-z]*\s+(\d{1,2})\s*-\s*(\d{1,2})$/;

/** One CSV line into its fields: commas split, double quotes hold commas and "" a quote. */
function splitLine(text: string): string[] | null {
  const fields: string[] = [];
  let field = '';
  let quoted = false;
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!;
    if (quoted) {
      const step = quotedStep(char, text[at + 1]);
      field += step.add;
      quoted = step.quoted;
      at += step.skip;
    } else if (char === '"' && field.trim() === '') {
      field = '';
      quoted = true;
    } else if (char === ',') {
      fields.push(field.trim());
      field = '';
    } else field += char;
  }
  if (quoted) return null;
  fields.push(field.trim());
  return fields;
}

/** Inside quotes: "" is a quote, a lone " closes them, anything else is kept. */
function quotedStep(char: string, next: string | undefined) {
  if (char !== '"') return { add: char, quoted: true, skip: 0 };
  return next === '"' ? { add: '"', quoted: true, skip: 1 } : { add: '', quoted: false, skip: 0 };
}

/** Free times as hours of the week, or null when any part does not read. */
export function parseFree(text: string): number[] | null {
  const hours = new Set<number>();
  for (const raw of text.split(';')) {
    const part = raw.trim().toLowerCase();
    if (part === '') continue;
    const found = FREE_PART.exec(part);
    if (!found) return null;
    const day = WEEKDAYS.indexOf(found[1] as (typeof WEEKDAYS)[number]);
    const from = Number(found[2]);
    const to = Number(found[3]);
    if (day < 0 || from >= to || to > 24) return null;
    for (let hour = from; hour < to; hour++) hours.add(day * 24 + hour);
  }
  return [...hours].sort((a, b) => a - b);
}

/** Skills as a clean list, or the problem with them. */
function parseSkills(text: string): string[] | RosterProblem['problem'] {
  const skills: string[] = [];
  for (const raw of text.split(';')) {
    const skill = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (skill === '' || skills.includes(skill)) continue;
    if (skill.length > ROSTER_SKILL_MAX) return 'skill_too_long';
    skills.push(skill);
  }
  return skills.length > ROSTER_SKILLS_MAX ? 'too_many_skills' : skills;
}

type Columns = { name: number; email: number; skills: number; free: number };

function headerOf(fields: string[]): { columns: Columns; ignored: string[] } {
  const names = fields.map((field) => field.trim().toLowerCase());
  const at = (column: string) => names.indexOf(column);
  return {
    columns: { name: at('name'), email: at('email'), skills: at('skills'), free: at('free') },
    ignored: fields.filter(
      (field, index) =>
        field.trim() !== '' && !(ROSTER_COLUMNS as readonly string[]).includes(names[index]!),
    ),
  };
}

/** One person's line, or the first problem with it. */
function personOf(
  fields: string[],
  columns: Columns,
  line: number,
): RosterPerson | RosterProblem['problem'] {
  const cell = (index: number) => (index >= 0 ? (fields[index] ?? '').trim() : '');
  const name = cell(columns.name).replace(/\s+/g, ' ');
  if (name === '') return 'missing_name';
  if (name.length > ROSTER_NAME_MAX) return 'name_too_long';
  const email = cell(columns.email).toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return 'bad_email';
  const skills = parseSkills(cell(columns.skills));
  if (typeof skills === 'string') return skills;
  const free = parseFree(cell(columns.free));
  if (!free) return 'bad_free';
  return { line, name, email, skills, free };
}

/** Every line after the header, as a person or the problem with it. */
function readPeople(lines: readonly string[], headerAt: number, columns: Columns) {
  const people: RosterPerson[] = [];
  const problems: RosterProblem[] = [];
  const seen = new Set<string>();
  for (let index = headerAt + 1; index < lines.length; index++) {
    const text = lines[index]!;
    if (text.trim() === '') continue;
    const line = index + 1;
    const fields = splitLine(text);
    const read = fields ? personOf(fields, columns, line) : 'bad_quotes';
    const problem =
      typeof read === 'string' ? read : seen.has(read.email) ? 'duplicate_email' : null;
    if (problem) {
      problems.push({ line, problem });
      continue;
    }
    const person = read as RosterPerson;
    seen.add(person.email);
    people.push(person);
  }
  return { people, problems };
}

/**
 * Read a roster. Every line that does not read is reported by its number,
 * and a roster with any problem is not used: the instructor fixes it and
 * tries again. Blank lines are skipped.
 */
export function parseRoster(text: string): ParsedRoster {
  if (text.length > ROSTER_TEXT_MAX) {
    return { people: [], problems: [{ line: 1, problem: 'too_long' }], ignored: [] };
  }
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const headerAt = lines.findIndex((line) => line.trim() !== '');
  const header = headerAt >= 0 ? splitLine(lines[headerAt]!) : null;
  if (!header) return { people: [], problems: [{ line: 1, problem: 'no_header' }], ignored: [] };
  const { columns, ignored } = headerOf(header);
  const missing: RosterProblem[] = [];
  if (columns.name < 0) missing.push({ line: headerAt + 1, problem: 'no_name_column' });
  if (columns.email < 0) missing.push({ line: headerAt + 1, problem: 'no_email_column' });
  if (missing.length > 0) return { people: [], problems: missing, ignored };

  const { people, problems } = readPeople(lines, headerAt, columns);
  if (people.length > ROSTER_MAX) {
    problems.push({ line: people[ROSTER_MAX]!.line, problem: 'too_many_people' });
  }
  return { people, problems, ignored };
}
