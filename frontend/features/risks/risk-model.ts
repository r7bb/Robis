import {
  type ArisingState,
  type HeatCell,
  inHeatCell,
  RISK_ISSUES_MAX,
  RISK_STANDING,
  type RiskBand,
  type RiskStatus,
  riskBand,
  riskScore,
} from '@robis/shared';
import { type CaptureStart, captureTitle } from '../capture/capture.ts';

/**
 * What the risk register page shows, worked out from the list as the API
 * sends it: plain functions, so the tests read them without a page.
 */

type StatusFilter = '' | RiskStatus | typeof RISK_STANDING;

/** The list's filters: status and owner go to the API, a heat map cell narrows what came back. */
export type RiskFilters = { status: StatusFilter; ownerId: string; cell: HeatCell | null };

/** Every risk not closed, by anyone, with no cell pressed. */
export const DEFAULT_FILTERS: RiskFilters = { status: RISK_STANDING, ownerId: '', cell: null };

/** The query the list asks the API with. */
export function listQuery(filters: RiskFilters): {
  status?: Exclude<StatusFilter, ''>;
  ownerId?: string;
} {
  return {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
  };
}

/** Whether anything narrows the list past the usual: then an empty list says so. */
export function isFiltered(filters: RiskFilters): boolean {
  return (
    filters.status !== DEFAULT_FILTERS.status || filters.ownerId !== '' || filters.cell !== null
  );
}

/** The risks the list shows: those in the pressed cell, or all that came back. */
export function shownRisks<T extends { likelihood: number; impact: number; status: RiskStatus }>(
  risks: readonly T[],
  cell: HeatCell | null,
): readonly T[] {
  return cell ? risks.filter((risk) => inHeatCell(risk, cell)) : risks;
}

/** Pressing a cell narrows the list to it; pressing it again shows all. */
export function pressCell(current: HeatCell | null, cell: HeatCell): HeatCell | null {
  return current && current.likelihood === cell.likelihood && current.impact === cell.impact
    ? null
    : cell;
}

/**
 * Each band's restrained tone, from the theme's tints, always with its own
 * ink so the number on it reads; never the only sign, as each cell and
 * row says its number and band in words too.
 */
export const BAND_TONES: Readonly<Record<RiskBand, string>> = {
  low: 'bg-tint-sage text-tint-sage-ink',
  medium: 'bg-tint-amber text-tint-amber-ink',
  high: 'bg-tint-coral text-tint-coral-ink',
};

/** A cell with nothing in it: quiet, whatever its band. */
export const EMPTY_CELL_TONE = 'bg-content/[0.03] text-faint';

export const riskHref = (workspaceId: string, riskId: string) =>
  `/workspaces/${workspaceId}/risks/${riskId}`;

/** The most high risks a meeting's pack lists. */
export const PACK_RISKS_SHOWN = 5;

/**
 * The risks a meeting's pack lists: those not closed whose score is high,
 * in the order given (the register's), at most `PACK_RISKS_SHOWN`, with
 * how many high ones there are in all.
 */
export function packRisks<T extends { likelihood: number; impact: number; status: RiskStatus }>(
  list: readonly T[],
): { shown: T[]; total: number } {
  const high = list.filter(
    (risk) => risk.status !== 'closed' && riskBand(riskScore(risk)) === 'high',
  );
  return { shown: high.slice(0, PACK_RISKS_SHOWN), total: high.length };
}

/** The words an issue made from a risk starts with, in the reader's language. */
type ReduceWords = {
  /** Before the risk's title: "Reduce RISK-3:". */
  lead: string;
  /** Filed as its description, with a link back to the risk. */
  description: string;
};

/**
 * Quick capture's start for an issue made to reduce a risk: the title
 * "Reduce RISK-3: <title>" cut to what an issue takes, a description with
 * the link back, and the risk, linked as the issue is filed.
 */
export function riskIssueStart(
  risk: { id: string; key: string; title: string },
  words: ReduceWords,
): CaptureStart {
  const title = `${words.lead} ${risk.title}`.replace(/\s+/g, ' ');
  return {
    title: captureTitle(title),
    description: words.description,
    from: risk.key,
    riskId: risk.id,
  };
}

/** An issue linked to a risk, as its page has it. */
type LinkedIssue = { state: ArisingState | 'hidden' };

/** Whether one more issue may be linked: fewer than `RISK_ISSUES_MAX` already. */
export function roomForIssue(linked: readonly LinkedIssue[]): boolean {
  return linked.length < RISK_ISSUES_MAX;
}
