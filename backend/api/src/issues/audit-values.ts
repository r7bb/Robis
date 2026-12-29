import { type Executor, issues, type PersonalFields } from '@robis/database';
import {
  ASSIGNEE_PERSONAL_FIELD,
  RECORDED_VALUE_FIELDS,
  type RecordedValueField,
} from '@robis/shared';
import { and, eq } from 'drizzle-orm';

/**
 * The new values an issue change records (R1), so Rewind can replay a
 * board's owners, priorities and plans as they were, not only its columns.
 *
 * Only enumerated fields, never prose: a description or a comment is never
 * copied, and a title only as the trail already names it. Each value is read
 * from the issue as it was saved, so what the trail says is what the change
 * left, whatever the edit asked for.
 *
 * The person an issue is given to is not written into the hashed payload.
 * Their id goes in the personal fields kept beside the event
 * (`audit-redaction.ts`), with them as its subject, so erasing them blanks
 * it and the chain still verifies; the payload says only that the event
 * keeps one (`personal: ['assigneeId']`). Taking it away from everyone
 * (null) names nobody, and is written plainly. An agent named as the
 * delegate is not a person, and is written plainly too.
 */

/** The saved issue, as much of it as the values are read from. */
export type SavedIssue = Partial<Record<RecordedValueField, string | number | null>>;

export type RecordedValues = {
  /** To spread into the event's payload. */
  payload: { values: Record<string, unknown>; personal?: [typeof ASSIGNEE_PERSONAL_FIELD] };
  /** For `recordAudit`'s input: the personal fields, when someone was given the issue. */
  beside: { personal?: PersonalFields };
};

/** What a new issue's event records: every field but its title, which it names already. */
export const FILED_VALUES = RECORDED_VALUE_FIELDS.filter((field) => field !== 'title');

/** The values of `touched` fields (those of them recorded at all), as saved. */
export function recordedValues(saved: SavedIssue, touched: Iterable<string>): RecordedValues {
  const asked = new Set(touched);
  const fields = RECORDED_VALUE_FIELDS.filter((field) => asked.has(field));
  const plain = fields.filter((field) => field !== 'assigneeId');
  const values = Object.fromEntries(plain.map((field) => [field, saved[field] ?? null]));
  if (!fields.includes('assigneeId')) return { payload: { values }, beside: {} };

  const assignee = saved.assigneeId;
  if (typeof assignee !== 'string') {
    return { payload: { values: { ...values, assigneeId: null } }, beside: {} };
  }
  return {
    payload: { values, personal: [ASSIGNEE_PERSONAL_FIELD] },
    beside: {
      personal: { subjectId: assignee, fields: { [ASSIGNEE_PERSONAL_FIELD]: assignee } },
    },
  };
}

/**
 * The values of `touched` fields as the issue holds them now, in the
 * caller's transaction: for a change saved without the row coming back.
 */
export async function valuesNow(
  tx: Executor,
  workspaceId: string,
  issueId: string,
  touched: Iterable<string>,
): Promise<RecordedValues> {
  const [saved] = await tx
    .select()
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)));
  return recordedValues(saved ?? {}, touched);
}
