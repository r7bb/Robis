'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { useStoredList } from '../../lib/use-stored-list.ts';
import { readRows, TABLE_ROWS_KEY } from './table-rows.ts';

/** Whether the table's rows are snug here, and how to change it. */
export function useSnugRows() {
  const { list, replace } = useStoredList(TABLE_ROWS_KEY, readRows);
  return { snug: list.includes('snug'), setSnug: (on: boolean) => replace(on ? ['snug'] : []) };
}

/** The switch beside Nested: a checkbox, the same size and look. */
export function SnugPick({ snug, onSnug }: { snug: boolean; onSnug: (on: boolean) => void }) {
  const { t } = useT();
  return (
    <label className="inline-flex h-8 cursor-pointer items-center gap-2 text-xs text-muted">
      <input
        type="checkbox"
        checked={snug}
        onChange={(event) => onSnug(event.target.checked)}
        className="h-4 w-4 accent-accent"
      />
      {t('table.snugRows')}
    </label>
  );
}
