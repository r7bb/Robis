'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { releaseOption } from '../../lib/plan-option-labels.ts';
import { useReleases } from './use-releases.ts';

/**
 * Which release an issue is part of, or none. Only releases still to ship
 * are offered; one that has shipped is shown, but not offered to others.
 */
export function ReleasePicker({
  workspaceId,
  value,
  canEdit,
  onChange,
}: {
  workspaceId: string;
  value: string | null;
  canEdit: boolean;
  onChange: (releaseId: string | null) => void;
}) {
  const { t, locale } = useT();
  const releases = useReleases(workspaceId);
  const offered = (releases.data?.releases ?? []).filter(
    (release) => !release.shippedAt || release.id === value,
  );
  if (offered.length === 0) {
    return <p className="text-xs text-faint">{t('issue.noReleases')}</p>;
  }
  const current = offered.find((release) => release.id === value);
  return (
    <select
      aria-label={t('issue.prop.release')}
      // Cut short where the list is narrow, the choice is whole on a hover.
      title={current ? releaseOption(current, new Date(), locale) : t('issue.inNoRelease')}
      value={value ?? ''}
      disabled={!canEdit || Boolean(current?.shippedAt)}
      onChange={(event) => onChange(event.target.value || null)}
      className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content disabled:opacity-60"
    >
      <option value="">{t('issue.inNoRelease')}</option>
      {offered.map((release) => (
        <option key={release.id} value={release.id}>
          {releaseOption(release, new Date(), locale)}
        </option>
      ))}
    </select>
  );
}
