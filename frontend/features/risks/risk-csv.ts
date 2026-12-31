import { csvCell, type RiskStatus, riskScore } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The register as CSV, for a board pack or an auditor: a row a risk, in
 * the order on screen, from the list already shown, so it holds nothing
 * the reader cannot already see. Headers and statuses are in the reader's
 * language. Every typed cell goes through `csvCell`, so a title a
 * spreadsheet would read as a formula is kept as text; the ratings and
 * score are numbers Robis holds, and go in as they are.
 */

type CsvRisk = {
  key: string;
  title: string;
  description: string | null;
  likelihood: number;
  impact: number;
  ownerName: string | null;
  status: RiskStatus;
  mitigation: string | null;
  reviewOn: string | null;
};

const HEADER: readonly MessageKey[] = [
  'risks.csv.col.key',
  'risks.csv.col.title',
  'risks.csv.col.description',
  'risks.csv.col.likelihood',
  'risks.csv.col.impact',
  'risks.csv.col.score',
  'risks.csv.col.owner',
  'risks.csv.col.status',
  'risks.csv.col.mitigation',
  'risks.csv.col.review',
];

function row(risk: CsvRisk, locale: Locale): string[] {
  return [
    csvCell(risk.key),
    csvCell(risk.title),
    csvCell(risk.description ?? ''),
    String(risk.likelihood),
    String(risk.impact),
    String(riskScore(risk)),
    csvCell(risk.ownerName ?? ''),
    csvCell(translate(locale, `risks.status.${risk.status}`)),
    csvCell(risk.mitigation ?? ''),
    risk.reviewOn ?? '',
  ];
}

export function risksCsv(risks: readonly CsvRisk[], locale: Locale): string {
  const header = HEADER.map((key) => csvCell(translate(locale, key)));
  const rows = risks.map((risk) => row(risk, locale));
  return `${[header, ...rows].map((cells) => cells.join(',')).join('\r\n')}\r\n`;
}

/** The file's name: "risk-register-2026-12-31.csv". */
export function risksCsvName(today: string): string {
  return `risk-register-${today}.csv`;
}
