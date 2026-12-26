import { z } from 'zod';
import { LABEL_COLOURS, type LabelColour } from './domain.ts';
import { withoutHiddenMarks } from './hidden-marks.ts';
import { isUuid } from './uuid.ts';

/**
 * A board's own fields (custom properties): a board names what else it
 * keeps about its issues, "Customer tier" or "Sprint goal", and each issue
 * on it may hold a value for each. What a value may be, by kind, is decided
 * here, pure, so the API, the issue page and the board agree and it is
 * tested without a database. Whether a person named is a member is the
 * API's to check.
 *
 * Values are kept as JSON: text, a URL, a day (`2026-12-26`), a person's
 * id and a choice's id as strings; a number as a number; a tick as `true`;
 * several choices as their ids, in the field's order. An empty value is no
 * value: clearing text, unticking a box or taking every choice off removes
 * it, so "has a value" and "is filled in" mean the same everywhere.
 */

export const BOARD_FIELD_KINDS = [
  'text',
  'number',
  'select',
  'multi_select',
  'date',
  'person',
  'checkbox',
  'url',
] as const;
export type BoardFieldKind = (typeof BOARD_FIELD_KINDS)[number];

/** The most fields one board keeps. */
export const BOARD_FIELDS_MAX = 25;
/** The longest a field's name may be. */
export const BOARD_FIELD_NAME_MAX = 40;
/** The longest a field's description may be. */
export const BOARD_FIELD_DESCRIPTION_MAX = 200;
/** The most choices a select field offers. */
export const BOARD_FIELD_OPTIONS_MAX = 50;
/** The longest a choice's name may be. */
export const BOARD_FIELD_OPTION_NAME_MAX = 40;
/** The longest a text value may be. */
export const BOARD_FIELD_TEXT_MAX = 500;
/** The longest a link may be. */
export const BOARD_FIELD_URL_MAX = 2000;
/** How many fields a board's cards show. */
export const BOARD_FIELDS_ON_CARD_MAX = 2;

/** Kinds whose values a board's issues may be listed by. */
export const FILTERABLE_FIELD_KINDS: readonly BoardFieldKind[] = [
  'select',
  'multi_select',
  'person',
  'checkbox',
];
/** Kinds that offer choices. */
export const CHOICE_FIELD_KINDS: readonly BoardFieldKind[] = ['select', 'multi_select'];

/** As a field filter's value: issues with no value for it. */
export const NO_FIELD_VALUE = 'none';

/** A choice a select field offers. */
export type FieldOption = { id: string; name: string; colour: LabelColour };

/** A field as these rules need it. */
export type BoardFieldLike = {
  id: string;
  name: string;
  kind: BoardFieldKind;
  options: readonly FieldOption[];
  /** For a number: the lowest and highest it may be, or null for no bound. */
  min: number | null;
  max: number | null;
  required: boolean;
  onCard: boolean;
  /** Its place among the board's, lowest first. */
  position: number;
};

/** A value as it is kept: never empty (see above). */
export type FieldValue = string | number | boolean | string[];

/** An issue's values, by field id. */
export type FieldValues = Record<string, FieldValue>;

/** A value as a client may send it, before it is checked against its field. */
export const fieldValueInput = z.union([
  z.string().max(BOARD_FIELD_URL_MAX),
  z.number(),
  z.boolean(),
  z.array(z.string().max(64)).max(BOARD_FIELD_OPTIONS_MAX),
]);

/** A value as the API answers with it. */
export const fieldValueOutput = z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]);

/** What checking a value says: the value to keep (null to clear it), or why not. */
export type ParsedFieldValue =
  | { ok: true; value: FieldValue | null }
  | { ok: false; error: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day, written `2026-12-26`, in the years a due day may be. */
export function isFieldDay(text: string): boolean {
  if (!DAY.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  const year = Number(text.slice(0, 4));
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === text &&
    year >= 2000 &&
    year <= 2999
  );
}

/** A web link people can open: http or https, with somewhere to go. */
export function isFieldUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0;
  } catch {
    return false;
  }
}

const ok = (value: FieldValue | null): ParsedFieldValue => ({ ok: true, value });
const no = (error: string): ParsedFieldValue => ({ ok: false, error });

function parseText(raw: unknown): ParsedFieldValue {
  if (typeof raw !== 'string') return no('Write some text');
  const text = withoutHiddenMarks(raw).trim();
  if (text.length > BOARD_FIELD_TEXT_MAX) {
    return no(`Keep it to ${BOARD_FIELD_TEXT_MAX} characters`);
  }
  return ok(text === '' ? null : text);
}

function parseNumber(field: BoardFieldLike, raw: unknown): ParsedFieldValue {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return no('Give a number');
  if (field.min !== null && raw < field.min) return no(`The lowest it may be is ${field.min}`);
  if (field.max !== null && raw > field.max) return no(`The highest it may be is ${field.max}`);
  return ok(raw);
}

function parseSelect(field: BoardFieldLike, raw: unknown): ParsedFieldValue {
  if (typeof raw !== 'string') return no('Pick one of the field’s choices');
  if (raw === '') return ok(null);
  return field.options.some((option) => option.id === raw)
    ? ok(raw)
    : no('That is not one of the field’s choices');
}

function parseMulti(field: BoardFieldLike, raw: unknown): ParsedFieldValue {
  if (!Array.isArray(raw) || raw.some((id) => typeof id !== 'string')) {
    return no('Pick from the field’s choices');
  }
  const picked = new Set(raw as string[]);
  if ([...picked].some((id) => !field.options.some((option) => option.id === id))) {
    return no('That is not one of the field’s choices');
  }
  // Kept in the field's own order, each once.
  const ids = field.options.filter((option) => picked.has(option.id)).map((option) => option.id);
  return ok(ids.length === 0 ? null : ids);
}

function parseDate(raw: unknown): ParsedFieldValue {
  if (typeof raw !== 'string') return no('Pick a day');
  if (raw === '') return ok(null);
  return isFieldDay(raw) ? ok(raw) : no('Pick a day between the years 2000 and 2999');
}

function parsePerson(raw: unknown): ParsedFieldValue {
  if (typeof raw !== 'string') return no('Pick a person');
  if (raw === '') return ok(null);
  return isUuid(raw) ? ok(raw.toLowerCase()) : no('Pick a person');
}

function parseUrl(raw: unknown): ParsedFieldValue {
  if (typeof raw !== 'string') return no('Give a link');
  const text = raw.trim();
  if (text === '') return ok(null);
  if (text.length > BOARD_FIELD_URL_MAX) return no(`Keep it to ${BOARD_FIELD_URL_MAX} characters`);
  return isFieldUrl(text) ? ok(text) : no('Give a link that starts with http:// or https://');
}

/**
 * Check a value against its field: what to keep, null to clear it, or why
 * it is refused. Null clears any field; an empty value clears it too.
 */
export function parseFieldValue(field: BoardFieldLike, raw: unknown): ParsedFieldValue {
  if (raw === null || raw === undefined) return ok(null);
  switch (field.kind) {
    case 'text':
      return parseText(raw);
    case 'number':
      return parseNumber(field, raw);
    case 'select':
      return parseSelect(field, raw);
    case 'multi_select':
      return parseMulti(field, raw);
    case 'date':
      return parseDate(raw);
    case 'person':
      return parsePerson(raw);
    case 'checkbox':
      return typeof raw === 'boolean' ? ok(raw ? true : null) : no('Tick it or not');
    case 'url':
      return parseUrl(raw);
  }
}

/**
 * A value kept before, as its field is now: a choice taken off the field
 * goes from it, and a value that no longer fits is dropped (null). Used
 * when an issue comes back from the Trash, and when a field loses choices.
 */
export function keptFieldValue(field: BoardFieldLike, value: unknown): FieldValue | null {
  if (field.kind === 'multi_select' && Array.isArray(value)) {
    const ids = value.filter(
      (id): id is string =>
        typeof id === 'string' && field.options.some((option) => option.id === id),
    );
    const parsed = parseMulti(field, ids);
    return parsed.ok ? parsed.value : null;
  }
  // A number kept before its bounds were tightened stays: it was right when set.
  if (field.kind === 'number') {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }
  const parsed = parseFieldValue(field, value);
  return parsed.ok ? parsed.value : null;
}

/** A field's values arrive from Postgres as JSON: only what fits the kept shapes. */
export function isFieldValue(value: unknown): value is FieldValue {
  return (
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    typeof value === 'boolean' ||
    (Array.isArray(value) && value.every((v) => typeof v === 'string'))
  );
}

/** Changes to an issue's values, by field id: null clears one. */
export type FieldChanges = Readonly<Record<string, FieldValue | null>>;

/** An issue's values with changes made, as a new record: null or an empty value clears one. */
export function applyFieldChanges(
  values: FieldValues | undefined,
  changes: FieldChanges,
): FieldValues {
  const next: FieldValues = { ...values };
  for (const [id, value] of Object.entries(changes)) {
    const empty =
      value === null || value === false || value === '' || (Array.isArray(value) && !value.length);
    if (empty) delete next[id];
    else next[id] = value;
  }
  return next;
}

/** Two sets of changes as one, the later winning field by field. */
export function mergeFieldChanges(
  earlier: FieldChanges | undefined,
  later: FieldChanges | undefined,
): FieldChanges | undefined {
  if (!earlier) return later;
  if (!later) return earlier;
  return { ...earlier, ...later };
}

/** The board's fields in their order. */
export function fieldsInOrder<T extends Pick<BoardFieldLike, 'position' | 'name'>>(
  fields: readonly T[],
): T[] {
  return [...fields].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

/** The fields its cards show, in the board's order, at most two. */
export function cardFields<T extends BoardFieldLike>(fields: readonly T[]): T[] {
  return fieldsInOrder(fields.filter((field) => field.onCard)).slice(0, BOARD_FIELDS_ON_CARD_MAX);
}

/** The required fields an issue has no value for: what stops it moving to Done. */
export function missingRequired<T extends BoardFieldLike>(
  fields: readonly T[],
  values: FieldValues,
): T[] {
  return fieldsInOrder(fields.filter((field) => field.required && values[field.id] === undefined));
}

/**
 * The fields' ids with one moved a step up or down, for the order to send;
 * null when it is already at that end, or not there.
 */
export function movedFieldOrder(
  fields: readonly Pick<BoardFieldLike, 'id' | 'position' | 'name'>[],
  fieldId: string,
  step: -1 | 1,
): string[] | null {
  const ids = fieldsInOrder(fields).map((field) => field.id);
  const at = ids.indexOf(fieldId);
  const to = at + step;
  if (at < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  next[at] = ids[to]!;
  next[to] = fieldId;
  return next;
}

/**
 * A value in words, as a card or a history line says it: a choice by its
 * name, several by theirs, a number and a day as written. A tick, a person,
 * text and a link are null: the caller says those its own way (a person by
 * today's name, never the words someone wrote into history).
 */
export function fieldValueWords(field: BoardFieldLike, value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const named = (id: unknown) => field.options.find((option) => option.id === id)?.name ?? null;
  switch (field.kind) {
    case 'select':
      return named(value);
    case 'multi_select': {
      if (!Array.isArray(value)) return null;
      const names = value.map(named).filter((name): name is string => name !== null);
      return names.length > 0 ? names.join(', ') : null;
    }
    case 'number':
      return typeof value === 'number' ? String(value) : null;
    case 'date':
      return typeof value === 'string' ? value : null;
    default:
      return null;
  }
}

/** A choice as a client sends it: with its id to keep one, without to add one. */
const optionInput = z.object({
  id: z.uuid().optional(),
  name: z
    .string()
    .trim()
    .min(1, 'Name the choice')
    .max(BOARD_FIELD_OPTION_NAME_MAX, `Keep a choice to ${BOARD_FIELD_OPTION_NAME_MAX} characters`)
    .transform((text) => withoutHiddenMarks(text).trim())
    .pipe(z.string().min(1, 'Name the choice')),
  colour: z.enum(LABEL_COLOURS),
});

/** A field's choices as sent: at most fifty, each name once whatever its case. */
export const fieldOptionsInput = z
  .array(optionInput)
  .max(BOARD_FIELD_OPTIONS_MAX, `A field offers at most ${BOARD_FIELD_OPTIONS_MAX} choices`)
  .refine(
    (options) => new Set(options.map((o) => o.name.toLowerCase())).size === options.length,
    'Name each choice once',
  )
  .refine(
    (options) => {
      const ids = options.flatMap((o) => (o.id ? [o.id.toLowerCase()] : []));
      return new Set(ids).size === ids.length;
    },
    { message: 'Name each choice once' },
  );
export type FieldOptionsInput = z.infer<typeof fieldOptionsInput>;

/**
 * The choices to keep: each sent with an id keeps it when the field had
 * it, a new one is given one. An id the field never had is refused, so a
 * client cannot point a choice at another field's.
 */
export function withOptionIds(
  sent: FieldOptionsInput,
  had: readonly FieldOption[],
  newId: () => string,
): FieldOption[] | null {
  const known = new Set(had.map((option) => option.id));
  const out: FieldOption[] = [];
  for (const option of sent) {
    const id = option.id?.toLowerCase();
    if (id && !known.has(id)) return null;
    out.push({ id: id ?? newId(), name: option.name, colour: option.colour });
  }
  return out;
}
