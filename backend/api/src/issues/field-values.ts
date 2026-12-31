import {
  type AuditActor,
  boardFields,
  type Executor,
  issueFieldValues,
  issues,
  memberNow,
  recordAudit,
  type Tx,
  workspaceMembers,
} from '@robis/database';
import {
  type BoardFieldLike,
  FILTERABLE_FIELD_KINDS,
  type FieldValue,
  type FieldValues,
  fieldsForType,
  fieldValueWords,
  isFieldValue,
  missingRequired,
  NO_FIELD_VALUE,
  parseFieldValue,
} from '@robis/shared';
import { and, asc, eq, inArray, type SQL, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { ApiError } from '../errors.ts';

/**
 * An issue's values for its board's own fields (board-fields.ts in the
 * contracts): checked, written and recorded here, for the issue's update
 * and for filing one; read for the issue and the board's list; and taken
 * out where they name a person whose account is gone.
 */

type FieldRow = typeof boardFields.$inferSelect;

/** A field row as the rules in the contracts read it. */
export function fieldLike(row: FieldRow): BoardFieldLike {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    options: row.options,
    min: row.numberMin,
    max: row.numberMax,
    required: row.required,
    onCard: row.onCard,
    position: row.position,
  };
}

/** A jsonb value as the driver hands it: parsed already, or as text. */
const parsedJson = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/** Only the values that fit the kept shapes, by field id. */
function valuesFrom(raw: unknown): FieldValues {
  const parsed = parsedJson(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return Object.fromEntries(Object.entries(parsed).filter(([, value]) => isFieldValue(value)));
}

/**
 * Each issue's values as one JSON object, read with its row: one index
 * lookup by issue (the table's key), for the board's list.
 */
export function fieldValuesSql(issueId: AnyPgColumn): SQL<FieldValues> {
  return sql`coalesce((select jsonb_object_agg(fv.field_id, fv.value) from ${issueFieldValues} fv where fv.issue_id = ${issueId}), '{}'::jsonb)`.mapWith(
    valuesFrom,
  );
}

/** One issue's values, by field id. */
export async function fieldValuesOf(
  db: Executor,
  workspaceId: string,
  issueId: string,
): Promise<FieldValues> {
  const rows = await db
    .select({ fieldId: issueFieldValues.fieldId, value: issueFieldValues.value })
    .from(issueFieldValues)
    .where(
      and(eq(issueFieldValues.issueId, issueId), eq(issueFieldValues.workspaceId, workspaceId)),
    );
  return Object.fromEntries(
    rows.flatMap((row) => {
      const value = parsedJson(row.value);
      return isFieldValue(value) ? [[row.fieldId, value]] : [];
    }),
  );
}

/** A board's fields, in their order. */
export async function fieldsOfBoard(db: Executor, workspaceId: string, projectId: string) {
  return db
    .select()
    .from(boardFields)
    .where(and(eq(boardFields.workspaceId, workspaceId), eq(boardFields.projectId, projectId)))
    .orderBy(asc(boardFields.position), asc(boardFields.createdAt));
}

/** Of `ids`, those that are members of the workspace. */
async function membersAmong(tx: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return new Set<string>();
  const rows = await tx
    .select({ id: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...ids]),
        memberNow(),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

type Wanted = { field: BoardFieldLike; value: FieldValue | null };

/**
 * The values asked for, each checked against its field: a field not on
 * this board, a value its kind does not take, or a person not a member is
 * refused plainly, naming the field.
 */
async function checked(
  tx: Tx,
  at: { workspaceId: string; projectId: string },
  changes: Readonly<Record<string, unknown>>,
): Promise<Wanted[]> {
  const ids = Object.keys(changes).map((id) => id.toLowerCase());
  const rows = await tx
    .select()
    .from(boardFields)
    .where(
      and(
        eq(boardFields.workspaceId, at.workspaceId),
        eq(boardFields.projectId, at.projectId),
        inArray(boardFields.id, ids),
      ),
    )
    .orderBy(asc(boardFields.id))
    // Held until the change commits, so none is deleted or changed meanwhile.
    .for('share');
  const byId = new Map(rows.map((row) => [row.id, fieldLike(row)]));
  const wanted = Object.entries(changes).map(([id, raw]) => {
    const field = byId.get(id.toLowerCase());
    if (!field) throw ApiError.badRequest('That field is not one of this board’s', 'bad_field');
    const parsed = parseFieldValue(field, raw);
    if (!parsed.ok) throw ApiError.badRequest(`${field.name}: ${parsed.error}`, 'bad_field_value');
    return { field, value: parsed.value };
  });
  const people = wanted.flatMap((w) =>
    w.field.kind === 'person' && typeof w.value === 'string' ? [w.value] : [],
  );
  const members = await membersAmong(tx, at.workspaceId, people);
  const outsider = people.find((id) => !members.has(id));
  if (outsider) {
    throw ApiError.badRequest('That person is not a member of this workspace', 'bad_person');
  }
  return wanted;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Set and clear an issue's values for its board's fields, in the caller's
 * transaction, and record each that changed on its history ("set Customer
 * tier to Gold"): a choice, number or day by its words, a tick as one; a
 * person, text or a link only by the field's name, never what was written.
 * Returns how many changed. `record` is off for an issue being filed,
 * whose filing is its history.
 */
export async function writeFieldValues(
  tx: Tx,
  actor: AuditActor,
  at: {
    workspaceId: string;
    projectId: string;
    issueId: string;
    issueKey: string;
    title: string;
    record?: boolean;
  },
  changes: Readonly<Record<string, unknown>> | undefined,
): Promise<number> {
  if (!changes || Object.keys(changes).length === 0) return 0;
  const wanted = await checked(tx, at, changes);
  const before = await fieldValuesOf(tx, at.workspaceId, at.issueId);
  const changed = wanted.filter((w) => !same(before[w.field.id], w.value));
  for (const { field, value } of changed) {
    const cleared = value === null;
    if (cleared) {
      await tx
        .delete(issueFieldValues)
        .where(
          and(
            eq(issueFieldValues.issueId, at.issueId),
            eq(issueFieldValues.fieldId, field.id),
            eq(issueFieldValues.workspaceId, at.workspaceId),
          ),
        );
    } else {
      await tx
        .insert(issueFieldValues)
        .values({ workspaceId: at.workspaceId, issueId: at.issueId, fieldId: field.id, value })
        .onConflictDoUpdate({
          target: [issueFieldValues.issueId, issueFieldValues.fieldId],
          set: { value: sql`excluded.value`, updatedAt: new Date() },
        });
    }
    if (at.record === false) continue;
    await recordAudit(tx, actor, {
      workspaceId: at.workspaceId,
      entityType: 'issue',
      entityId: at.issueId,
      eventType: cleared ? 'issue.field_cleared' : 'issue.field_set',
      payload: {
        key: at.issueKey,
        title: at.title,
        fieldId: field.id,
        field: field.name,
        kind: field.kind,
        value: fieldValueWords(field, value),
      },
    });
  }
  return changed.length;
}

/**
 * The first of the board's required fields the issue has no value for, or
 * null. A field only for other types than the issue's is not asked for.
 */
export async function firstMissingRequired(
  tx: Executor,
  at: { workspaceId: string; projectId: string; issueId: string },
): Promise<string | null> {
  const fields = await fieldsOfBoard(tx, at.workspaceId, at.projectId);
  if (!fields.some((field) => field.required)) return null;
  const [issue] = await tx
    .select({ typeId: issues.typeId })
    .from(issues)
    .where(and(eq(issues.id, at.issueId), eq(issues.workspaceId, at.workspaceId)));
  const values = await fieldValuesOf(tx, at.workspaceId, at.issueId);
  const asked = fieldsForType(fields, issue?.typeId ?? null);
  const [first] = missingRequired(asked.map(fieldLike), values);
  return first?.name ?? null;
}

/**
 * Refuse a move to Done while one of the board's required fields has no
 * value on the issue, naming the first. Read after the edit's own values
 * are written, so one change may fill a field and finish the issue.
 */
export async function assertRequiredFilled(
  tx: Executor,
  at: { workspaceId: string; projectId: string; issueId: string },
) {
  const missing = await firstMissingRequired(tx, at);
  if (missing) {
    throw ApiError.badRequest(`Fill in ${missing} before moving it to Done`, 'field_required');
  }
}

/** The ids as a Postgres text array, for `= any(...)`. */
const textArray = (ids: readonly string[]) =>
  ids.length === 0
    ? sql`'{}'::text[]`
    : sql`array[${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )}]::text[]`;

/**
 * A board's issues with this value for one of its fields (`issues.list`):
 * a choice, a person, a tick or not, or none at all. Refused for a field
 * not on the board, or of a kind not listed by value.
 */
export async function fieldFilterCondition(
  db: Executor,
  at: { workspaceId: string; projectId: string },
  issueId: AnyPgColumn,
  fieldId: string,
  wanted: string,
): Promise<SQL> {
  const [field] = await db
    .select({ id: boardFields.id, kind: boardFields.kind })
    .from(boardFields)
    .where(
      and(
        eq(boardFields.id, fieldId),
        eq(boardFields.workspaceId, at.workspaceId),
        eq(boardFields.projectId, at.projectId),
      ),
    );
  if (!field) throw ApiError.badRequest('That field is not one of this board’s', 'bad_field');
  if (!FILTERABLE_FIELD_KINDS.includes(field.kind)) {
    throw ApiError.badRequest('Issues are listed by a choice, person or tick only', 'bad_field');
  }
  const has = (match: SQL) =>
    sql`exists (select 1 from ${issueFieldValues} fv where fv.issue_id = ${issueId} and fv.field_id = ${field.id} and ${match})`;
  if (wanted === NO_FIELD_VALUE) return sql`not ${has(sql`true`)}`;
  if (field.kind === 'checkbox') {
    return wanted === 'true' ? has(sql`fv.value = 'true'::jsonb`) : sql`not ${has(sql`true`)}`;
  }
  if (field.kind === 'multi_select') {
    return has(sql`fv.value @> jsonb_build_array(${wanted}::text)`);
  }
  return has(sql`fv.value = to_jsonb(${wanted.toLowerCase()}::text)`);
}

/**
 * After a field's choices change: a choice taken off goes from every
 * issue's value, and a value left with none is removed.
 */
export async function dropGoneChoices(tx: Tx, workspaceId: string, field: BoardFieldLike) {
  const kept = textArray(field.options.map((option) => option.id));
  const at = and(
    eq(issueFieldValues.fieldId, field.id),
    eq(issueFieldValues.workspaceId, workspaceId),
  );
  if (field.kind === 'multi_select') {
    await tx
      .update(issueFieldValues)
      .set({
        value: sql`coalesce((select jsonb_agg(e) from jsonb_array_elements(${issueFieldValues.value}) e where e #>> '{}' = any(${kept})), '[]'::jsonb)`,
        updatedAt: new Date(),
      })
      .where(
        and(
          at,
          sql`exists (select 1 from jsonb_array_elements(${issueFieldValues.value}) e where not (e #>> '{}' = any(${kept})))`,
        ),
      );
    await tx.delete(issueFieldValues).where(and(at, sql`${issueFieldValues.value} = '[]'::jsonb`));
    return;
  }
  if (field.kind === 'select') {
    await tx
      .delete(issueFieldValues)
      .where(and(at, sql`not (${issueFieldValues.value} #>> '{}' = any(${kept}))`));
  }
}

/**
 * When an account is deleted: every person field naming it is cleared, on
 * every board, as the person it named is gone. Values naming them in the
 * Trash go with `forgetPersonInSnapshot`.
 */
export async function forgetPersonInFields(tx: Executor, userId: string) {
  await tx.execute(sql`
    delete from ${issueFieldValues} fv
     using ${boardFields} f
     where f.id = fv.field_id and f.kind = 'person' and fv.value = to_jsonb(${userId}::text)`);
}
