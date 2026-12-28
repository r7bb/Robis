import type { ProjectReport } from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { PluralKey, Vars } from '../../lib/i18n/translate.ts';

/**
 * A board's report, as the page and its Markdown copy say it: which period
 * each choice reads, and the same sections in the same order as text. Pure,
 * so the Markdown a team downloads is tested without a browser.
 */

const DAY_MS = 86_400_000;
/** The days Last 30 days reaches back. */
const RECENT_DAYS = 30;

export const REPORT_PRESETS = [
  { id: 'life', label: 'report.preset.life' },
  { id: 'cycle', label: 'report.preset.cycle' },
  { id: 'recent', label: 'report.preset.recent' },
  { id: 'custom', label: 'report.preset.custom' },
] as const satisfies readonly { id: string; label: MessageKey }[];

export type ReportPreset = (typeof REPORT_PRESETS)[number]['id'];

/** The period asked for: instants, or nothing for the board's life so far. */
export type PeriodQuery = { from?: string; to?: string };

/** The start of a calendar day (`2026-12-01`) on this device's clock. */
const startOfDay = (day: string) => new Date(`${day}T00:00:00`);
/** The last moment of a calendar day on this device's clock. */
const endOfDay = (day: string) => new Date(startOfDay(day).getTime() + DAY_MS - 1);

/**
 * The period a choice reads, or null while it cannot be read yet: This
 * cycle with no cycle under way, or chosen days not both set or the wrong
 * way round. The board's life so far asks for nothing and lets the board
 * say when it began.
 */
export function periodFor(
  preset: ReportPreset,
  {
    now,
    cycle,
    custom,
  }: {
    now: Date;
    cycle: { startsOn: string; endsOn: string } | null;
    custom: { from: string; to: string };
  },
): PeriodQuery | null {
  switch (preset) {
    case 'life':
      return {};
    case 'cycle':
      return cycle
        ? {
            from: startOfDay(cycle.startsOn).toISOString(),
            to: endOfDay(cycle.endsOn).toISOString(),
          }
        : null;
    case 'recent':
      return {
        from: new Date(now.getTime() - RECENT_DAYS * DAY_MS).toISOString(),
        to: now.toISOString(),
      };
    case 'custom':
      if (!custom.from || !custom.to || custom.from > custom.to) return null;
      return { from: startOfDay(custom.from).toISOString(), to: endOfDay(custom.to).toISOString() };
  }
}

/** What the Markdown copy needs to say things in the reader's language. */
export type ReportWords = {
  t: (key: MessageKey, vars?: Vars) => string;
  plural: (key: PluralKey, count: number, vars?: Vars) => string;
  /** A day as the reader writes it, from an ISO instant or a calendar day. */
  day: (value: string | Date) => string;
  /** Where a decision is read in full. */
  decisionUrl: (id: string) => string;
  /** Where an issue is read in full. */
  issueUrl: (id: string) => string;
};

/**
 * Words as Markdown reads them literally: the characters that would make a
 * heading, a link, emphasis or a table escaped, and lines run together.
 */
export function markdownText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/([\\`*_{}[\]()#+\-.!|<>~])/g, '\\$1');
}

type Section = { heading: string; lines: string[] };

function milestoneLines(report: ProjectReport, w: ReportWords): string[] {
  if (report.milestones.length === 0) return [w.t('report.milestonesNone')];
  return report.milestones.map((m) => {
    const when = m.targetOn ? w.day(m.targetOn) : w.t('report.noDay');
    const state = w.t(m.finished ? 'report.milestoneDone' : 'report.milestoneOpen');
    const counts = w.t('report.milestoneCounts', { done: m.done, total: m.total });
    return `- **${markdownText(m.name)}**, ${when}: ${state} (${counts})`;
  });
}

function decisionLines(report: ProjectReport, w: ReportWords): string[] {
  if (report.decisions.length === 0) return [w.t('report.decisionsNone')];
  return report.decisions.map(
    (d) =>
      `- [${d.key}](${w.decisionUrl(d.id)}) ${markdownText(d.title)}: ${w.t(`decision.state.${d.status}`)}, ${w.day(d.decidedAt)}`,
  );
}

function countLines(
  rows: readonly { name: string; count: number }[],
  none: number,
  noneName: string,
) {
  const named = rows.map((row) => `  - ${markdownText(row.name)}: ${row.count}`);
  return none > 0 ? [...named, `  - ${noneName}: ${none}`] : named;
}

function finishedLines(report: ProjectReport, w: ReportWords): string[] {
  const { finished } = report;
  if (finished.total === 0) return [w.t('report.finishedNone')];
  return [
    `${w.plural('report.finishedTotal', finished.total)}, ${w.plural('report.finishedPeople', finished.people)}.`,
    '',
    `- ${w.t('report.byLabel')}`,
    ...countLines(finished.byLabel, finished.unlabelled, w.t('report.noLabel')),
    `- ${w.t('report.byType')}`,
    ...countLines(finished.byType, finished.untyped, w.t('report.noType')),
  ];
}

function cycleLines(report: ProjectReport, w: ReportWords): string[] {
  if (report.cycles.length === 0) return [w.t('report.cyclesNone')];
  return [
    `| ${w.t('report.cycle')} | ${w.t('report.cycleDays')} | ${w.t('report.cyclePlanned')} | ${w.t('report.cycleFinished')} |`,
    '| --- | --- | ---: | ---: |',
    ...report.cycles.map((c) => {
      const days = w.t('report.periodLine', { from: w.day(c.startsOn), to: w.day(c.endsOn) });
      return `| ${markdownText(c.name)} | ${days} | ${c.planned} | ${c.finished} |`;
    }),
  ];
}

function retroLines(report: ProjectReport, w: ReportWords): string[] {
  if (report.retros.length === 0) return [w.t('report.retrosNone')];
  return report.retros.flatMap((r) => [
    `### ${markdownText(r.subjectName)}, ${w.day(r.createdAt)}`,
    '',
    `${w.t('report.tryNext')}:`,
    '',
    ...(r.tryNext.length === 0
      ? [w.t('report.tryNextNone')]
      : r.tryNext.map((card) => `- ${markdownText(card.body)}`)),
    '',
  ]);
}

function openLines(report: ProjectReport, w: ReportWords): string[] {
  const { open } = report;
  if (open.count === 0) return [w.t('report.openNone')];
  return [
    `${w.plural('report.openCount', open.count)}. ${w.t('report.oldest')}:`,
    '',
    ...open.oldest.map(
      (issue) =>
        `- [${issue.key}](${w.issueUrl(issue.id)}) ${markdownText(issue.title)}, ${w.day(issue.createdAt)}`,
    ),
  ];
}

/** The report's sections, in the order the page shows them. */
export function reportSections(report: ProjectReport, w: ReportWords): Section[] {
  return [
    { heading: w.t('report.milestones'), lines: milestoneLines(report, w) },
    { heading: w.t('report.decisions'), lines: decisionLines(report, w) },
    { heading: w.t('report.finished'), lines: finishedLines(report, w) },
    { heading: w.t('report.cycles'), lines: cycleLines(report, w) },
    { heading: w.t('report.retros'), lines: retroLines(report, w) },
    { heading: w.t('report.open'), lines: openLines(report, w) },
  ];
}

/** The whole report as Markdown: the same content as the page, to keep or hand in. */
export function reportMarkdown(report: ProjectReport, w: ReportWords): string {
  const period = w.t('report.periodLine', {
    from: w.day(report.period.from),
    to: w.day(report.period.to),
  });
  const body = reportSections(report, w).flatMap((section) => [
    `## ${section.heading}`,
    '',
    ...section.lines,
    '',
  ]);
  const lines = [`# ${markdownText(report.board.name)}`, '', period, '', ...body];
  // One blank line between blocks, one newline at the end.
  return `${lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()}\n`;
}

/** A file name for the copy: the board's key and the period's days. */
export function reportFileName(report: ProjectReport): string {
  const day = (value: string | Date) => new Date(value).toISOString().slice(0, 10);
  return `${report.board.key}-report-${day(report.period.from)}-${day(report.period.to)}.md`;
}
