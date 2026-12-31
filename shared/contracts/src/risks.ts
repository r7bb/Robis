/**
 * The risk register: what could go wrong for a team or a board, how likely
 * it is and how much it would hurt (each 1 to 5), who owns it, what is
 * being done about it and when it is looked at again. Keyed `RISK-3` per
 * workspace. Kept here so the API, the web app and the tests agree.
 */

export const RISK_STATUSES = ['open', 'mitigating', 'accepted', 'closed'] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];

/** Every status but closed: the risks that still stand, which the heat map counts. */
export const RISK_STANDING = 'standing';

/** The scale likelihood and impact are each rated on. */
export const RISK_SCALE_MIN = 1;
export const RISK_SCALE_MAX = 5;

export const RISK_TITLE_MAX = 200;
export const RISK_TEXT_MAX = 4000;

/** Risks one list answers with at most: well past what a register holds. */
export const RISKS_LIST_MAX = 500;

/** Risks one person may add or change in a minute. */
export const RISKS_PER_MINUTE = 30;

/** The most risks to review Your day lists. */
export const MY_RISK_REVIEWS_SHOWN = 20;

/** The most issues one risk links to: the work done about it, well past what one needs. */
export const RISK_ISSUES_MAX = 50;

const RISK_KEY_PREFIX = 'RISK';

/** A risk's key from its number: `RISK-3`. */
export function riskKey(number: number): string {
  return `${RISK_KEY_PREFIX}-${number}`;
}

/** The number in a key like `RISK-3` or `risk-3`, or null when it is not one. */
export function riskNumberOf(key: string): number | null {
  const match = /^RISK-(\d{1,9})$/i.exec(key.trim());
  if (!match) return null;
  const number = Number(match[1]);
  return number > 0 ? number : null;
}

/** A risk's score: its likelihood times its impact, 1 to 25. */
export function riskScore(risk: { likelihood: number; impact: number }): number {
  return risk.likelihood * risk.impact;
}

export type RiskBand = 'low' | 'medium' | 'high';

/** The highest score still low, and the highest still medium; above that it is high. */
const LOW_MAX = 4;
const MEDIUM_MAX = 9;

/** How a score reads: low (1 to 4), medium (5 to 9) or high (10 to 25). */
export function riskBand(score: number): RiskBand {
  if (score <= LOW_MAX) return 'low';
  return score <= MEDIUM_MAX ? 'medium' : 'high';
}

type Sortable = { likelihood: number; impact: number; reviewOn: string | null; number: number };

/**
 * The register's order: the highest score first; among equal scores the
 * soonest review day, those with none after every dated one; then by key.
 * A copy: the list given is left as it was.
 */
export function sortRisks<T extends Sortable>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => {
    const byScore = riskScore(b) - riskScore(a);
    if (byScore !== 0) return byScore;
    if (a.reviewOn !== b.reviewOn) {
      if (a.reviewOn === null) return 1;
      if (b.reviewOn === null) return -1;
      return a.reviewOn < b.reviewOn ? -1 : 1;
    }
    return a.number - b.number;
  });
}

/** The heat map's rows, top to bottom: likelihood 5 down to 1. */
export const HEAT_LIKELIHOODS = [5, 4, 3, 2, 1] as const;
/** Its columns, left to right: impact 1 up to 5. */
export const HEAT_IMPACTS = [1, 2, 3, 4, 5] as const;

/** One cell of the heat map. */
export type HeatCell = { likelihood: number; impact: number };

/** Whether a risk counts in the heat map: it still stands. */
export function countsInHeatMap(risk: { status: RiskStatus }): boolean {
  return risk.status !== 'closed';
}

/** Whether a risk sits in a cell of the heat map, and so shows when that cell is pressed. */
export function inHeatCell(
  risk: { likelihood: number; impact: number; status: RiskStatus },
  cell: HeatCell,
): boolean {
  return (
    countsInHeatMap(risk) && risk.likelihood === cell.likelihood && risk.impact === cell.impact
  );
}

/**
 * How many standing risks sit in each cell, as rows of likelihood 5 to 1,
 * each a count for impact 1 to 5. A closed risk is not counted.
 */
export function heatMapCounts(
  risks: readonly { likelihood: number; impact: number; status: RiskStatus }[],
): number[][] {
  return HEAT_LIKELIHOODS.map((likelihood) =>
    HEAT_IMPACTS.map(
      (impact) => risks.filter((risk) => inHeatCell(risk, { likelihood, impact })).length,
    ),
  );
}

/** Whether a risk's review day has come: on or before `today`, and it is not closed. */
export function reviewIsDue(
  risk: { reviewOn: string | null; status: RiskStatus },
  today: string,
): boolean {
  return risk.status !== 'closed' && risk.reviewOn !== null && risk.reviewOn <= today;
}
