import type { ContributionCategory } from '@robis/shared';

/**
 * What a yearbook holds (X4), read from the workspace by `readYearbook`
 * and written out as pages by `assembleYearbook`. People appear by name
 * alone: no username, no email address, no id.
 */

type YearbookIssue = {
  key: string;
  title: string;
  assignee: string | null;
  priority: string;
  dueOn: string | null;
};

type YearbookColumn = { name: string; issues: YearbookIssue[] };

export type YearbookBoard = {
  key: string;
  name: string;
  archived: boolean;
  columns: YearbookColumn[];
};

export type YearbookDecision = {
  key: string;
  title: string;
  status: string;
  statement: string;
  rationale: string | null;
  confidence: string;
  owner: string | null;
  decidedAt: string | null;
  /** Objections and concerns, oldest first: shown before the options. */
  dissent: { kind: string; author: string | null; body: string; at: string }[];
  options: { label: string; chosen: boolean; reason: string | null }[];
};

type YearbookMinutesVersion = {
  version: number;
  approvedAt: string;
  text: string;
  contentHash: string;
  /** The signed statement (`minutesStatement`), its signature and key; null when unsigned. */
  statement: string;
  signature: string | null;
  keyId: string | null;
};

export type YearbookMinutes = {
  meeting: string;
  startsAt: string;
  versions: YearbookMinutesVersion[];
};

export type YearbookProof = {
  person: string;
  from: string;
  to: string;
  publishedAt: string;
  categories: { category: ContributionCategory; count: number; minutes: number | null }[];
  /** The exact text that was signed, its signature and key. */
  summary: string;
  signature: string;
  keyId: string;
};

export type YearbookContribution = {
  person: string;
  /** The ten rule kept: below ten there is no figure. */
  categories: { category: ContributionCategory; count: number | null; fewerThanTen: boolean }[];
};

/** A sign-up sheet held in the period, as totals: nobody who signed up is named. */
export type YearbookEvent = {
  title: string;
  heldOn: string;
  place: string | null;
  shifts: number;
  /** Places on all its shifts, and how many were taken: the waitlist holds none. */
  places: number;
  taken: number;
  /** Hours credited to those who showed up, added up: each credit is its shift's hours. */
  hoursCredited: number;
};

export type YearbookContent = {
  workspace: { name: string; slug: string };
  madeBy: string | null;
  madeAt: string;
  period: { from: string; to: string };
  boards: YearbookBoard[];
  decisions: YearbookDecision[];
  minutes: YearbookMinutes[];
  /** Oldest first. */
  events: YearbookEvent[];
  proofs: YearbookProof[];
  contributions: YearbookContribution[];
};
