import { randomUUID } from 'node:crypto';
import { boardFields, holdLock, type Tx } from '@robis/database';
import {
  BOARD_FIELD_OPTION_NAME_MAX,
  BOARD_FIELD_OPTIONS_MAX,
  BOARD_FIELDS_MAX,
  type BoardFieldLike,
  CHOICE_FIELD_KINDS,
  LABEL_COLOURS,
  parseFieldValue,
} from '@robis/shared';
import { and, count, eq, max } from 'drizzle-orm';
import { fieldLike, fieldsOfBoard } from '../issues/field-values.ts';
import type { ImportedFieldValue, ImportedIssue } from './model.ts';

/**
 * The board's own fields imported values go into (a Robis export keeps
 * them with their field): matched by name, ignoring case, and kind; made
 * where the board has none of that name, while it has room. A field it
 * cannot have (the name taken by another kind, or the board full) leaves
 * those values out, as does a choice the board's field does not offer.
 */

const nameKey = (name: string) => name.trim().toLowerCase();

/** The fields asked for, by name, the first of each name winning. */
function askedFields(wanted: readonly ImportedIssue[]) {
  const asked = new Map<string, ImportedFieldValue['field']>();
  for (const issue of wanted) {
    for (const { field } of issue.fields ?? []) {
      if (!asked.has(nameKey(field.name))) asked.set(nameKey(field.name), field);
    }
  }
  return asked;
}

/** The source field's choices, each name once, as many as a field offers. */
function choicesOf(field: ImportedFieldValue['field']) {
  if (!CHOICE_FIELD_KINDS.includes(field.kind)) return [];
  const seen = new Set<string>();
  return field.options
    .map((o) => ({ ...o, name: o.name.trim().slice(0, BOARD_FIELD_OPTION_NAME_MAX) }))
    .filter((o) => o.name && !seen.has(o.name.toLowerCase()) && seen.add(o.name.toLowerCase()))
    .slice(0, BOARD_FIELD_OPTIONS_MAX)
    .map((o, i) => ({
      id: randomUUID(),
      name: o.name,
      colour: o.colour ?? LABEL_COLOURS[i % LABEL_COLOURS.length]!,
    }));
}

/** The board's fields for imported values, by lower-case name; made where missing. */
export async function importFields(
  tx: Tx,
  at: { workspaceId: string; projectId: string },
  wanted: readonly ImportedIssue[],
): Promise<Map<string, BoardFieldLike>> {
  const asked = askedFields(wanted);
  if (asked.size === 0) return new Map();
  // The same lock the board's own changes take, so the count holds.
  await holdLock(tx, `board-fields:${at.projectId}`);
  const have = await fieldsOfBoard(tx, at.workspaceId, at.projectId);
  const byName = new Map(have.map((row) => [nameKey(row.name), fieldLike(row)]));
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(boardFields)
    .where(eq(boardFields.projectId, at.projectId));
  let room = BOARD_FIELDS_MAX - n;
  for (const [key, field] of asked) {
    if (byName.has(key) || room <= 0) continue;
    const [{ last } = { last: null }] = await tx
      .select({ last: max(boardFields.position) })
      .from(boardFields)
      .where(and(eq(boardFields.projectId, at.projectId)));
    const bounded = field.kind === 'number';
    const [row] = await tx
      .insert(boardFields)
      .values({
        workspaceId: at.workspaceId,
        projectId: at.projectId,
        name: field.name.trim(),
        kind: field.kind,
        description: field.description?.trim().slice(0, 200) || null,
        options: choicesOf(field),
        numberMin: bounded ? field.min : null,
        numberMax:
          bounded && (field.min === null || field.max === null || field.min <= field.max)
            ? field.max
            : null,
        position: last === null ? 0 : last + 1,
      })
      .returning();
    byName.set(key, fieldLike(row!));
    room -= 1;
  }
  return byName;
}

/** A value as it came, with a choice by name, as the board's field keeps it. */
function localValue(field: BoardFieldLike, value: unknown): unknown {
  const idOf = (name: unknown) =>
    typeof name === 'string'
      ? field.options.find((o) => o.name.toLowerCase() === name.trim().toLowerCase())?.id
      : undefined;
  if (field.kind === 'select') return idOf(value);
  if (field.kind === 'multi_select') {
    return Array.isArray(value) ? value.map(idOf).filter((id) => id !== undefined) : undefined;
  }
  return value;
}

/**
 * An imported issue's values, by the board's field ids: each matched by
 * name and kind, and kept only where it is one the field takes.
 */
export function importedValues(
  issue: ImportedIssue,
  fields: ReadonlyMap<string, BoardFieldLike>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const { field: source, value } of issue.fields ?? []) {
    const field = fields.get(nameKey(source.name));
    if (!field || field.kind !== source.kind || field.kind === 'person') continue;
    const parsed = parseFieldValue(field, localValue(field, value));
    if (parsed.ok && parsed.value !== null) out[field.id] = parsed.value;
  }
  return out;
}
