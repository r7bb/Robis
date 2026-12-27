'use client';

import { type FieldValue, type FieldValues, fieldsForType, type Role } from '@robis/shared';
import { useId } from 'react';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { may } from '../../lib/permissions.ts';
import { useBoardFields } from '../board/use-board-fields.ts';
import { FieldEditor } from './field-editors.tsx';
import { VALUE_CELL } from './property-look.ts';
import { fieldKey, fieldRows } from './property-rows.ts';

/**
 * An issue's values for its board's own fields, under its properties, each
 * changed where it stands: those with a value, those required before Done
 * (marked beside their names) and those just added; the rest wait behind
 * Add property (property-rows.ts). A board with none shows nothing here,
 * nor one only for other types than the issue's.
 */
export function IssueFields({
  workspaceId,
  projectId,
  typeId,
  values,
  role,
  members,
  added,
  onChange,
}: {
  workspaceId: string;
  projectId: string;
  /** Its type: a field only for other types is not shown. */
  typeId: string | null;
  values: FieldValues;
  role: Role | undefined;
  members: readonly Member[] | undefined;
  /** What Add property has shown on this issue (`fieldKey`). */
  added: ReadonlySet<string>;
  onChange: (fieldId: string, value: FieldValue | null) => void;
}) {
  const { t } = useT();
  const headingId = useId();
  const { shown: fields } = useIssueFieldRows(workspaceId, projectId, typeId, values, added);
  if (fields.length === 0) return null;
  const canEdit = may(role, 'editIssue');
  return (
    <section aria-labelledby={headingId} className="mt-4 border-t border-line/60 pt-3">
      <h3 id={headingId} className="mb-1 px-2 text-xs font-medium text-muted">
        {t('fields.heading')}
      </h3>
      <dl className="grid gap-y-0.5">
        {fields.map((field) => (
          <div
            key={field.id}
            data-property={fieldKey(field.id)}
            className="grid min-h-8 grid-cols-[6rem_minmax(0,1fr)] items-start gap-x-2"
          >
            <dt
              className="flex h-8 min-w-0 items-center gap-1 text-xs text-muted"
              // Its description on a hover, or its whole name where the name is cut short.
              title={field.description ?? field.name}
            >
              <span className="truncate">{field.name}</span>
              {field.required ? (
                <span className="shrink-0 text-faint" title={t('fields.requiredHint')}>
                  <span aria-hidden="true">*</span>
                  <span className="sr-only">{t('fields.requiredHint')}</span>
                </span>
              ) : null}
            </dt>
            <dd className={`min-w-0 ${VALUE_CELL}`}>
              <FieldEditor
                field={field}
                value={values[field.id]}
                canEdit={canEdit}
                members={members}
                onChange={(value) => onChange(field.id, value)}
              />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The board's fields for this issue's type, split into those shown and those Add property offers. */
export function useIssueFieldRows(
  workspaceId: string,
  projectId: string,
  typeId: string | null,
  values: FieldValues,
  added: ReadonlySet<string>,
) {
  const fields = fieldsForType(useBoardFields(workspaceId, projectId).fields, typeId);
  return fieldRows(fields, values, added);
}
