'use client';

import { type EstimatePoints, type EstimateScale, isEstimatePoints } from '@robis/shared';
import { pointsChoice, pointsChoices } from '../../lib/estimate.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { VALUE_SELECT } from './property-look.ts';

/**
 * An issue's estimate on a board that estimates in points or sizes: a
 * list of the points (1, 2, 3, 5, 8, 13) or the sizes (XS to XL, kept as
 * their points), or none. Saved as soon as it is chosen. Its minutes, if
 * it has any, stay as they are.
 */
export function EstimatePointsField({
  scale,
  estimatePoints,
  canEdit,
  onChange,
}: {
  scale: Exclude<EstimateScale, 'time'>;
  estimatePoints: number | null;
  canEdit: boolean;
  onChange: (estimatePoints: EstimatePoints | null) => void;
}) {
  const { t, locale } = useT();
  const chosen = pointsChoice(scale, estimatePoints);
  return (
    <select
      aria-label={t('issue.prop.estimate')}
      value={chosen ?? ''}
      disabled={!canEdit}
      onChange={(event) => {
        const points = Number(event.target.value);
        onChange(event.target.value && isEstimatePoints(points) ? points : null);
      }}
      className={VALUE_SELECT}
    >
      <option value="">{t('issue.estimateNone')}</option>
      {pointsChoices(scale, locale).map((choice) => (
        <option key={choice.points} value={choice.points}>
          {choice.label}
        </option>
      ))}
    </select>
  );
}
