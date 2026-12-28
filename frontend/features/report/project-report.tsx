'use client';

import { contracts, type ProjectReport as Report } from '@robis/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { WordedDate } from '../../components/ui/worded-date.tsx';
import { call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { saveFile } from '../../lib/save-file.ts';
import { segmentedStyle } from '../../lib/segmented.ts';
import {
  type PeriodQuery,
  periodFor,
  REPORT_PRESETS,
  type ReportPreset,
  reportFileName,
  reportMarkdown,
} from './report-model.ts';
import { ReportSections } from './report-sections.tsx';

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const BUTTON = `inline-flex min-h-10 items-center rounded-md border border-line bg-raised px-3 text-sm font-medium text-content shadow-card transition-colors hover:bg-surface disabled:opacity-50 ${RING}`;
const FIELD =
  'h-10 rounded-md border border-line bg-surface px-2 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A day as the reader writes it: a calendar day stays that day wherever they are. */
function dayWords(value: string | Date): string {
  const at =
    typeof value === 'string' && CALENDAR_DAY.test(value)
      ? new Date(`${value}T12:00:00`)
      : new Date(value);
  return dateFormat({ day: 'numeric', month: 'long', year: 'numeric' }).format(at);
}

function PresetChoice({
  value,
  onChange,
}: {
  value: ReportPreset;
  onChange: (next: ReportPreset) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="min-w-0">
      <legend className="text-xs font-medium text-muted">{t('report.period')}</legend>
      <div
        className="segmented mt-1.5 grid gap-1 rounded-lg border border-line bg-surface p-1"
        style={{
          ...segmentedStyle(
            REPORT_PRESETS.length,
            REPORT_PRESETS.findIndex((preset) => preset.id === value),
            { pill: 'raised' },
          ),
          gridTemplateColumns: `repeat(${REPORT_PRESETS.length}, minmax(0, 1fr))`,
        }}
      >
        {REPORT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            aria-pressed={value === preset.id}
            onClick={() => onChange(preset.id)}
            className={`min-h-10 rounded-md px-2 py-1 text-xs font-medium transition-colors ${RING} ${
              value === preset.id ? 'text-content' : 'text-muted hover:text-content'
            }`}
          >
            {t(preset.label)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function useReport(workspaceId: string, projectId: string, period: PeriodQuery | null) {
  return useQuery({
    queryKey: ['project-report', workspaceId, projectId, period],
    queryFn: () =>
      call(contracts['projects.report'], {
        params: { workspaceId, projectId },
        query: period ?? {},
      }),
    enabled: period !== null,
    placeholderData: keepPreviousData,
  });
}

/** What stops the report being read yet, said to the reader; null when nothing does. */
function waitingFor(preset: ReportPreset, period: PeriodQuery | null, hasCycle: boolean) {
  if (preset === 'cycle' && !hasCycle) return 'report.noCycle' as const;
  if (preset === 'custom' && period === null) return 'report.customHint' as const;
  return null;
}

function CustomDays({
  value,
  onChange,
}: {
  value: { from: string; to: string };
  onChange: (next: { from: string; to: string }) => void;
}) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-3">
      {(['from', 'to'] as const).map((end) => (
        <WordedDate
          key={end}
          value={value[end]}
          words={t(end === 'from' ? 'report.from' : 'report.to')}
          shown={value[end] ? dayWords(value[end]) : undefined}
          onChange={(event) => onChange({ ...value, [end]: event.target.value })}
          aria-label={t(end === 'from' ? 'report.from' : 'report.to')}
          className={FIELD}
          box="flex-1 sm:flex-none sm:w-48"
        />
      ))}
    </div>
  );
}

function ReportBody({
  report,
  workspaceId,
  busy,
  now,
}: {
  report: Report;
  workspaceId: string;
  busy: boolean;
  now: Date;
}) {
  const { t } = useT();
  return (
    <article data-report="" aria-labelledby="report-heading" aria-busy={busy} className="mt-8">
      <header className="mb-4">
        <h2 id="report-heading" className="text-lg font-semibold text-content">
          {report.board.name}
        </h2>
        <p className="mt-0.5 text-sm text-muted">
          {t('report.periodLine', {
            from: dayWords(report.period.from),
            to: dayWords(report.period.to),
          })}
        </p>
        <p data-print-only="" className="mt-0.5 text-xs text-muted">
          {t('report.made', { day: dayWords(now) })}
        </p>
      </header>
      <ReportSections report={report} day={dayWords} workspaceId={workspaceId} />
    </article>
  );
}

/**
 * A board's report for a period: chosen at the top, shown as sections,
 * printed (or saved as a PDF) a section to a sheet with the controls left
 * off, or downloaded as Markdown with the same content.
 */
export function ProjectReportView({
  workspaceId,
  projectId,
}: {
  workspaceId: string;
  projectId: string;
}) {
  const { t, plural } = useT();
  const [preset, setPreset] = useState<ReportPreset>('life');
  const [custom, setCustom] = useState({ from: '', to: '' });
  // The cycle under way, learnt from the first report read, whatever its period.
  const [cycle, setCycle] = useState<Report['currentCycle']>(null);
  const [now] = useState(() => new Date());
  const period = periodFor(preset, { now, cycle, custom });
  const report = useReport(workspaceId, projectId, period);
  const data = report.data;
  if (data?.currentCycle && data.currentCycle.id !== cycle?.id) setCycle(data.currentCycle);
  const title = data ? t('report.title', { board: data.board.name }) : t('report.menu');
  usePageTitle(title);
  const waiting = waitingFor(preset, period, cycle !== null);
  const ready = data && !waiting ? data : null;

  function download(shown: Report) {
    const origin = window.location.origin;
    const words = {
      t,
      plural,
      day: dayWords,
      decisionUrl: (id: string) => `${origin}/workspaces/${workspaceId}/decisions/${id}`,
      issueUrl: (id: string) => `${origin}${issueHref(workspaceId, id)}`,
    };
    saveFile(reportFileName(shown), reportMarkdown(shown, words), 'text/markdown;charset=utf-8');
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      <div data-print-hide="">
        <h1 className="text-balance text-xl font-semibold tracking-tight text-content">{title}</h1>
        <p className="mt-1.5 max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">
          {t('report.lead')}
        </p>
        <div className="mt-6 space-y-3">
          <PresetChoice value={preset} onChange={setPreset} />
          {preset === 'custom' ? <CustomDays value={custom} onChange={setCustom} /> : null}
          <p role="status" className="text-sm text-muted empty:hidden">
            {waiting ? t(waiting) : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BUTTON}
              disabled={!ready}
              onClick={() => window.print()}
            >
              {t('report.print')}
            </button>
            <button
              type="button"
              className={BUTTON}
              disabled={!ready}
              onClick={() => ready && download(ready)}
            >
              {t('report.markdown')}
            </button>
          </div>
        </div>
      </div>

      {report.isError ? (
        <p role="alert" className="mt-6 text-sm text-danger-soft">
          {t('report.failed')}
        </p>
      ) : ready ? (
        <ReportBody report={ready} workspaceId={workspaceId} busy={report.isFetching} now={now} />
      ) : waiting ? null : (
        <p className="mt-6 text-sm text-muted">{t('report.loading')}</p>
      )}
    </div>
  );
}
