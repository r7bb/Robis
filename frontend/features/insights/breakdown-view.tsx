'use client';

import {
  BREAKDOWN_MEASURES,
  BREAKDOWN_PERIODS,
  BREAKDOWN_SLICES,
  type BreakdownMeasure,
  type BreakdownOptions,
  type BreakdownPeriod,
  type BreakdownSlice,
  contracts,
} from '@robis/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type ReactNode, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  type Breakdown,
  barShare,
  breakdownKey,
  MEASURE_NAMES,
  PERIOD_NAMES,
  rowName,
  rowNote,
  SLICE_NAMES,
  valueText,
} from './breakdown-model.ts';

/**
 * Break it down: one measure by one slice, as a ranked list of bars with
 * every value printed beside its bar. It is a table underneath, so a screen
 * reader reads the name and value of each row; the bars are left out of it.
 * One series, so no legend: the caption says what is plotted.
 */
export function BreakdownSection({
  workspaceId,
  preset,
  action,
  className = 'mt-10',
}: {
  workspaceId: string;
  /** Fixed choices, as a dashboard pins them: no pickers, and only the board named, if any. */
  preset?: BreakdownOptions;
  /** Beside the heading, given the choices made, such as Add to dashboard. */
  action?: (options: BreakdownOptions) => ReactNode;
  className?: string;
}) {
  const { t } = useT();
  const headingId = useId();
  const [measure, setMeasure] = useState<BreakdownMeasure>(preset?.measure ?? 'open');
  const [slice, setSlice] = useState<BreakdownSlice>(preset?.slice ?? 'label');
  const [period, setPeriod] = useState<BreakdownPeriod>(preset?.period ?? '4w');
  const projectId = preset?.projectId;
  const breakdown = useQuery({
    queryKey: breakdownKey(workspaceId, measure, slice, period, projectId),
    queryFn: () =>
      call(contracts['insights.breakdown'], {
        params: { workspaceId },
        query: { measure, slice, period, ...(projectId ? { projectId } : {}) },
      }),
    // The last answer stays up while the next is worked out, so the list does not jump.
    placeholderData: keepPreviousData,
  });

  return (
    <section aria-labelledby={headingId} className={className}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-sm font-semibold text-content">
          {t('insights.breakdown.heading')}
        </h2>
        {action?.({ measure, slice, period })}
      </div>
      {preset ? null : <p className="mt-1 text-xs text-faint">{t('insights.breakdown.lead')}</p>}
      {preset ? null : (
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-2">
          <Picker
            label={t('insights.breakdown.measure')}
            value={measure}
            options={BREAKDOWN_MEASURES.map((value) => ({ value, name: t(MEASURE_NAMES[value]) }))}
            onChange={setMeasure}
            data={{ 'data-breakdown-measure': measure }}
          />
          <Picker
            label={t('insights.breakdown.slice')}
            value={slice}
            options={BREAKDOWN_SLICES.map((value) => ({ value, name: t(SLICE_NAMES[value]) }))}
            onChange={setSlice}
            data={{ 'data-breakdown-slice': slice }}
          />
          <Picker
            label={t('insights.breakdown.period')}
            value={period}
            options={BREAKDOWN_PERIODS.map((value) => ({ value, name: t(PERIOD_NAMES[value]) }))}
            onChange={setPeriod}
          />
        </div>
      )}
      <Notes measure={measure} slice={slice} minSample={breakdown.data?.minSample} />
      <div aria-busy={breakdown.isFetching} className="mt-3">
        {breakdown.data ? (
          <BreakdownTable breakdown={breakdown.data} />
        ) : breakdown.isPending ? (
          <div className="h-40 animate-pulse rounded-xl border border-line/60 bg-raised/70 motion-reduce:animate-none" />
        ) : (
          <p role="alert" className="text-sm text-muted">
            {t('insights.breakdown.failed')}
          </p>
        )}
      </div>
    </section>
  );
}

/** What the chosen measure and slice need said: what open means, multi-label rows, the sample. */
function Notes({
  measure,
  slice,
  minSample,
}: {
  measure: BreakdownMeasure;
  slice: BreakdownSlice;
  minSample: number | undefined;
}) {
  const { t } = useT();
  const said = [
    measure === 'open' ? t('insights.breakdown.openNow') : '',
    slice === 'label' ? t('insights.breakdown.labelNote') : '',
    measure === 'cycle' && minSample !== undefined
      ? t('insights.breakdown.cycleNote', { min: String(minSample) })
      : '',
  ].filter(Boolean);
  if (said.length === 0) return null;
  return (
    <p className="mt-2 max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
      {said.join(' ')}
    </p>
  );
}

/** A labelled choice, as the breakdown and a dashboard's new view offer them. */
export function Picker<V extends string>({
  label,
  value,
  options,
  onChange,
  data,
}: {
  label: string;
  value: V;
  options: readonly { value: V; name: string }[];
  onChange: (value: V) => void;
  data?: Readonly<Record<`data-${string}`, string>>;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[0.6875rem] text-faint">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as V)}
        className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        {...data}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function BreakdownTable({ breakdown }: { breakdown: Breakdown }) {
  const { t, plural, locale } = useT();
  const { measure, slice, rows, otherSlices, total } = breakdown;
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted">
        {t(measure === 'open' ? 'insights.breakdown.emptyOpen' : 'insights.breakdown.emptyDone')}
      </p>
    );
  }
  const measureName = t(MEASURE_NAMES[measure]);
  const sliceName = t(SLICE_NAMES[slice]);
  return (
    <div className="rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card sm:px-5">
      <table className="w-full table-fixed border-collapse text-sm">
        <caption className="sr-only">
          {t('insights.breakdown.caption', {
            measure: measureName,
            slice: sliceName.toLocaleLowerCase(locale),
          })}
        </caption>
        <thead>
          <tr className="text-left text-[0.6875rem] text-faint">
            <th scope="col" className="pb-1.5 font-normal">
              {sliceName}
            </th>
            <th scope="col" className="w-32 pb-1.5 text-right font-normal">
              {measureName}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={`${row.bucket}:${row.key ?? ''}`}
              data-breakdown-row={row.bucket}
              className="border-t border-line/50 align-top"
            >
              <th scope="row" className="py-2 pr-3 text-left font-normal">
                <Name muted={row.bucket !== 'item'}>
                  {rowName(row, slice, otherSlices, locale)}
                </Name>
                <Bar share={barShare(row, rows)} quiet={row.bucket === 'other'} />
                <RowNote text={rowNote(row, measure, locale)} />
              </th>
              <td
                className={`py-2 text-right tabular-nums ${row.value === null ? 'text-xs text-faint' : 'font-medium text-content'}`}
              >
                {valueText(row, measure, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* Said aloud when a new choice is worked out, not the whole table again. */}
      <p
        role="status"
        className="mt-2 border-t border-line/50 pt-2 text-[0.6875rem] tabular-nums text-faint"
      >
        {plural('insights.breakdown.total', total, { count: String(total) })}
      </p>
    </div>
  );
}

function Name({ muted, children }: { muted: boolean; children: ReactNode }) {
  return (
    <span className={`block truncate ${muted ? 'text-muted' : 'text-content'}`}>{children}</span>
  );
}

/** The value against the largest: thin, square at the baseline, rounded at its end. */
function Bar({ share, quiet }: { share: number; quiet: boolean }) {
  if (share === 0) return null;
  return (
    <div aria-hidden="true" className="mt-1.5 h-1.5">
      <div
        className={`h-full rounded-r ${quiet ? 'bg-faint' : 'bg-accent'}`}
        style={{ width: `${share * 100}%` }}
      />
    </div>
  );
}

function RowNote({ text }: { text: string | null }) {
  if (!text) return null;
  return <span className="mt-1 block text-[0.6875rem] font-normal text-faint">{text}</span>;
}
