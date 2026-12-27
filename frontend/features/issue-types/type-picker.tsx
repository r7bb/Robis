'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { TypeIcon } from './type-icon.tsx';
import { usePickableTypes } from './use-issue-types.ts';

/**
 * An issue's type: its icon, then a list of the types its board uses, by
 * name, with No type first. An archived type it already has stays shown,
 * marked so, but nothing else archived is offered. Nothing at all in a
 * workspace with no types yet, so a board without them looks as it did.
 */
export function TypePicker({
  workspaceId,
  projectId,
  value,
  canEdit,
  onChange,
  className,
}: {
  workspaceId: string;
  projectId: string;
  value: string | null;
  canEdit: boolean;
  onChange: (typeId: string | null) => void;
  /** The list's own look, where it sits: the issue's rail, or the board's form. */
  className: string;
}) {
  const { t } = useT();
  const { pickable, byId } = usePickableTypes(workspaceId, projectId, value);
  if (pickable.length === 0) return null;
  const current = value ? byId.get(value) : undefined;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {current ? <TypeIcon type={current} /> : null}
      <select
        aria-label={t('types.field')}
        // Cut short where the list is narrow, the choice is whole on a hover.
        title={current?.name ?? t('types.none')}
        data-type-picker=""
        value={value ?? ''}
        disabled={!canEdit}
        onChange={(event) => onChange(event.target.value || null)}
        className={className}
      >
        <option value="">{t('types.none')}</option>
        {pickable.map((type) => (
          <option key={type.id} value={type.id}>
            {type.archived ? t('types.archivedName', { name: type.name }) : type.name}
          </option>
        ))}
      </select>
    </span>
  );
}
