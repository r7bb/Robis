'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMilestones } from './use-milestones.ts';

/** Which of its board's milestones an issue counts towards, or none. */
export function MilestonePicker({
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
  onChange: (milestoneId: string | null) => void;
}) {
  const { t } = useT();
  const milestones = useMilestones(workspaceId, projectId);
  const list = milestones.data?.milestones ?? [];
  // Still loading (or failed): say nothing rather than "no milestones".
  if (!milestones.isSuccess) return null;
  if (list.length === 0) {
    return <p className="text-xs text-faint">{t('issue.noMilestones')}</p>;
  }
  return (
    <select
      aria-label={t('issue.prop.milestone')}
      // Cut short where the list is narrow, the choice is whole on a hover.
      title={list.find((milestone) => milestone.id === value)?.name ?? t('issue.noMilestone')}
      data-milestone-picker=""
      value={value ?? ''}
      disabled={!canEdit}
      onChange={(event) => onChange(event.target.value || null)}
      className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content disabled:opacity-60"
    >
      <option value="">{t('issue.noMilestone')}</option>
      {list.map((milestone) => (
        <option key={milestone.id} value={milestone.id}>
          {milestone.name}
        </option>
      ))}
    </select>
  );
}
