'use client';

import type { ProjectReport } from '@robis/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';

/**
 * The report's sections as the page (and the printed sheets) show them:
 * each its own section, so printing starts each on a new sheet. The same
 * content, in the same order, as `reportMarkdown`.
 */

const LINK =
  'rounded font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const NONE = 'text-sm text-muted';
const TABLE = 'mt-3 w-full border-collapse text-left text-sm';
const HEAD = 'border-b border-line py-1.5 pr-3 text-xs font-medium text-muted';
const CELL = 'border-b border-line/60 py-1.5 pr-3 align-top';

type Day = (value: string | Date) => string;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      data-report-section=""
      aria-labelledby={id}
      className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <h3 id={id} className="text-base font-semibold text-content">
        {title}
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Milestones({ report, day }: { report: ProjectReport; day: Day }) {
  const { t } = useT();
  return (
    <Section id="report-milestones" title={t('report.milestones')}>
      {report.milestones.length === 0 ? (
        <p className={NONE}>{t('report.milestonesNone')}</p>
      ) : (
        <ul className="divide-y divide-line/60 text-sm">
          {report.milestones.map((m) => (
            <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
              <span className="font-medium text-content">{m.name}</span>
              <span className="text-muted">
                {m.targetOn ? day(m.targetOn) : t('report.noDay')}
                {' · '}
                <span className={m.finished ? 'text-content' : ''}>
                  {t(m.finished ? 'report.milestoneDone' : 'report.milestoneOpen')}
                </span>
                {' · '}
                {t('report.milestoneCounts', { done: m.done, total: m.total })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Decisions({
  report,
  day,
  workspaceId,
}: {
  report: ProjectReport;
  day: Day;
  workspaceId: string;
}) {
  const { t } = useT();
  return (
    <Section id="report-decisions" title={t('report.decisions')}>
      {report.decisions.length === 0 ? (
        <p className={NONE}>{t('report.decisionsNone')}</p>
      ) : (
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={HEAD}>{t('report.colKey')}</th>
              <th className={HEAD}>{t('report.colTitle')}</th>
              <th className={HEAD}>{t('report.colStatus')}</th>
              <th className={HEAD}>{t('report.colDate')}</th>
            </tr>
          </thead>
          <tbody>
            {report.decisions.map((d) => (
              <tr key={d.id}>
                <td className={`${CELL} whitespace-nowrap`}>
                  <Link href={`/workspaces/${workspaceId}/decisions/${d.id}`} className={LINK}>
                    {d.key}
                  </Link>
                </td>
                <td className={`${CELL} text-content`}>{d.title}</td>
                <td className={`${CELL} text-muted`}>{t(`decision.state.${d.status}`)}</td>
                <td className={`${CELL} whitespace-nowrap text-muted`}>{day(d.decidedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}

function Counts({
  title,
  rows,
  none,
  noneName,
}: {
  title: string;
  rows: readonly { name: string; count: number }[];
  none: number;
  noneName: string;
}) {
  const all = none > 0 ? [...rows, { name: noneName, count: none }] : rows;
  return (
    <div className="min-w-0">
      <h4 className="text-xs font-medium text-muted">{title}</h4>
      <dl className="mt-1.5 space-y-1 text-sm">
        {all.map((row) => (
          <div key={row.name} className="flex justify-between gap-3">
            <dt className="truncate text-content">{row.name}</dt>
            <dd className="tabular-nums text-muted">{row.count}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Finished({ report }: { report: ProjectReport }) {
  const { t, plural } = useT();
  const { finished } = report;
  return (
    <Section id="report-finished" title={t('report.finished')}>
      {finished.total === 0 ? (
        <p className={NONE}>{t('report.finishedNone')}</p>
      ) : (
        <>
          <p className="text-sm text-content">
            {plural('report.finishedTotal', finished.total)},{' '}
            {plural('report.finishedPeople', finished.people)}.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <Counts
              title={t('report.byLabel')}
              rows={finished.byLabel}
              none={finished.unlabelled}
              noneName={t('report.noLabel')}
            />
            <Counts
              title={t('report.byType')}
              rows={finished.byType}
              none={finished.untyped}
              noneName={t('report.noType')}
            />
          </div>
          <p className="mt-3 text-xs text-muted">{t('report.finishedNote')}</p>
        </>
      )}
    </Section>
  );
}

function Cycles({ report, day }: { report: ProjectReport; day: Day }) {
  const { t } = useT();
  return (
    <Section id="report-cycles" title={t('report.cycles')}>
      {report.cycles.length === 0 ? (
        <p className={NONE}>{t('report.cyclesNone')}</p>
      ) : (
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={HEAD}>{t('report.cycle')}</th>
              <th className={HEAD}>{t('report.cycleDays')}</th>
              <th className={`${HEAD} text-right`}>{t('report.cyclePlanned')}</th>
              <th className={`${HEAD} text-right`}>{t('report.cycleFinished')}</th>
            </tr>
          </thead>
          <tbody>
            {report.cycles.map((c) => (
              <tr key={c.id}>
                <td className={`${CELL} text-content`}>{c.name}</td>
                <td className={`${CELL} text-muted`}>
                  {t('report.periodLine', { from: day(c.startsOn), to: day(c.endsOn) })}
                </td>
                <td className={`${CELL} text-right tabular-nums`}>{c.planned}</td>
                <td className={`${CELL} text-right tabular-nums`}>{c.finished}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}

function Retros({ report, day }: { report: ProjectReport; day: Day }) {
  const { t } = useT();
  return (
    <Section id="report-retros" title={t('report.retros')}>
      {report.retros.length === 0 ? (
        <p className={NONE}>{t('report.retrosNone')}</p>
      ) : (
        <ul className="space-y-4">
          {report.retros.map((r) => (
            <li key={r.id}>
              <p className="text-sm font-medium text-content">
                {r.subjectName}
                <span className="font-normal text-muted"> · {day(r.createdAt)}</span>
              </p>
              <p className="mt-1 text-xs font-medium text-muted">{t('report.tryNext')}</p>
              {r.tryNext.length === 0 ? (
                <p className={`mt-0.5 ${NONE}`}>{t('report.tryNextNone')}</p>
              ) : (
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-content">
                  {r.tryNext.map((card) => (
                    <li key={card.id}>{card.body}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function OpenNow({
  report,
  day,
  workspaceId,
}: {
  report: ProjectReport;
  day: Day;
  workspaceId: string;
}) {
  const { t, plural } = useT();
  const { open } = report;
  return (
    <Section id="report-open" title={t('report.open')}>
      {open.count === 0 ? (
        <p className={NONE}>{t('report.openNone')}</p>
      ) : (
        <>
          <p className="text-sm text-content">
            {plural('report.openCount', open.count)}. {t('report.oldest')}:
          </p>
          <ul className="mt-2 divide-y divide-line/60 text-sm">
            {open.oldest.map((issue) => (
              <li key={issue.id} className="flex items-baseline gap-3 py-1.5">
                <Link href={issueHref(workspaceId, issue.id)} className={`${LINK} shrink-0`}>
                  {issue.key}
                </Link>
                <span className="min-w-0 flex-1 text-content">{issue.title}</span>
                <span className="shrink-0 text-muted">{day(issue.createdAt)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

/** Every section, in the order the Markdown copy has them. */
export function ReportSections({
  report,
  day,
  workspaceId,
}: {
  report: ProjectReport;
  day: Day;
  workspaceId: string;
}) {
  return (
    <div className="space-y-4">
      <Milestones report={report} day={day} />
      <Decisions report={report} day={day} workspaceId={workspaceId} />
      <Finished report={report} />
      <Cycles report={report} day={day} />
      <Retros report={report} day={day} />
      <OpenNow report={report} day={day} workspaceId={workspaceId} />
    </div>
  );
}
