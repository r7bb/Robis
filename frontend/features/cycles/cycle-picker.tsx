'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { cycleOption } from '../../lib/plan-option-labels.ts';
import { useCycles } from './use-cycles.ts';

/** Which of its board's cycles an issue is planned for, or none. */
export function CyclePicker({
  workspaceId,
  projectId,
  value,
  canEdit,
  onChange,
}: {
  workspaceId: string;
  projectId: string;
  value: string | null;
  canEdit: boolean;
  onChange: (cycleId: string | null) => void;
}) {
  const { t, locale } = useT();
  const cycles = useCycles(workspaceId, projectId);
  const list = cycles.data?.cycles ?? [];
  if (list.length === 0) {
    return <p className="text-xs text-faint">{t('issue.noCycles')}</p>;
  }
  const current = list.find((cycle) => cycle.id === value);
  return (
    <select
      aria-label={t('issue.prop.cycle')}
      // Cut short where the list is narrow, the choice is whole on a hover.
      title={current ? cycleOption(current, new Date(), locale) : t('issue.notPlanned')}
      value={value ?? ''}
      disabled={!canEdit}
      onChange={(event) => onChange(event.target.value || null)}
      className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content disabled:opacity-60"
    >
      <option value="">{t('issue.notPlanned')}</option>
      {list.map((cycle) => (
        <option key={cycle.id} value={cycle.id}>
          {cycleOption(cycle, new Date(), locale)}
        </option>
      ))}
    </select>
  );
}
