'use client';

import {
  HEAT_IMPACTS,
  HEAT_LIKELIHOODS,
  type HeatCell,
  heatMapCounts,
  type RiskBand,
  type RiskStatus,
  riskBand,
} from '@robis/shared';
import { useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { BAND_TONES, EMPTY_CELL_TONE } from './risk-model.ts';

type Counted = { likelihood: number; impact: number; status: RiskStatus };

const BANDS: readonly RiskBand[] = ['low', 'medium', 'high'];

const CELL =
  'flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold tabular-nums';

/**
 * The register at a glance: a 5 by 5 table of how many risks not closed
 * sit at each likelihood (rows, 5 at the top) and impact (columns, 1 at
 * the left). Each count is a button that narrows the list to those risks,
 * pressed until pressed again. Every cell says its number; the band's
 * tone only repeats what the legend and the label say in words.
 */
export function RiskHeatMap({
  risks,
  pressed,
  onPress,
}: {
  risks: readonly Counted[];
  pressed: HeatCell | null;
  onPress: (cell: HeatCell) => void;
}) {
  const { t } = useT();
  const headingId = useId();
  const counts = heatMapCounts(risks);
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={headingId} className="text-sm font-semibold text-content">
          {t('risks.heat.heading')}
        </h2>
        <p className="text-xs text-muted">{t('risks.heat.lead')}</p>
      </div>
      <div className="rounded-xl border border-line/70 bg-raised p-2 shadow-card sm:p-3">
        <table className="w-full table-fixed border-separate border-spacing-1 text-center">
          <caption className="sr-only">{t('risks.heat.caption')}</caption>
          <thead className="text-xs text-muted">
            <tr>
              <td className="w-16" />
              <th scope="colgroup" colSpan={HEAT_IMPACTS.length} className="pb-0.5 font-medium">
                {t('risks.heat.impact')}
              </th>
            </tr>
            <tr>
              <th scope="col" className="w-16 text-left font-medium">
                {t('risks.heat.likelihood')}
              </th>
              {HEAT_IMPACTS.map((impact) => (
                <th key={impact} scope="col" className="font-medium tabular-nums">
                  {impact}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {HEAT_LIKELIHOODS.map((likelihood, row) => (
              <tr key={likelihood}>
                <th scope="row" className="text-left text-xs font-medium tabular-nums text-muted">
                  {likelihood}
                </th>
                {HEAT_IMPACTS.map((impact, column) => (
                  <td key={impact} className="p-0">
                    <Cell
                      cell={{ likelihood, impact }}
                      count={counts[row]?.[column] ?? 0}
                      pressed={pressed?.likelihood === likelihood && pressed.impact === impact}
                      onPress={onPress}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <Legend />
      </div>
    </section>
  );
}

function Cell({
  cell,
  count,
  pressed,
  onPress,
}: {
  cell: HeatCell;
  count: number;
  pressed: boolean;
  onPress: (cell: HeatCell) => void;
}) {
  const { t, plural } = useT();
  const score = cell.likelihood * cell.impact;
  const band = riskBand(score);
  if (count === 0) return <span className={`${CELL} font-normal ${EMPTY_CELL_TONE}`}>0</span>;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={plural('risks.heat.cell', count, {
        likelihood: cell.likelihood,
        impact: cell.impact,
        score,
        band: t(`risks.band.${band}`),
      })}
      data-heat-cell={`${cell.likelihood}-${cell.impact}`}
      onClick={() => onPress(cell)}
      className={`${CELL} transition-[box-shadow,transform] duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.97] ${BAND_TONES[band]} ${pressed ? 'ring-2 ring-content ring-offset-1 ring-offset-raised' : ''}`}
    >
      {count}
    </button>
  );
}

/** The three bands in words, each beside its tone. */
function Legend() {
  const { t } = useT();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted">
      <span className="sr-only">{t('risks.heat.legend')}</span>
      {BANDS.map((band) => (
        <span key={band} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-3 rounded-sm ${BAND_TONES[band]}`} />
          {t(`risks.heat.bandRange.${band}`)}
        </span>
      ))}
    </div>
  );
}
