import { csvCell } from './csv.ts';
import type { Locale } from './locales.ts';

/**
 * Reimbursement requests (organization mode): a member asks to be paid
 * back for something they bought for the group, with its receipts, and the
 * request goes through the workspace's approving seats in order (by
 * default the Treasurer, then the President). Approvals belong to seats,
 * not people: each step is decided by whoever holds its seat on the day,
 * so a change of officers moves the queue with no change to the request.
 * No money moves through Robis: Paid is a record the paying seat keeps.
 *
 * The pure rules live here, for the API and the web app alike: amounts in
 * minor units, the allowed currencies, who may decide a step, how the
 * chain moves on, and the CSV a treasurer downloads.
 */

/**
 * Where a request stands: a draft its requester is still writing; submitted
 * (with one seat after another); sent back to its requester with a reason;
 * approved by every seat; paid, as the paying seat recorded; or withdrawn.
 */
export const REIMBURSEMENT_STATES = [
  'draft',
  'submitted',
  'sent_back',
  'approved',
  'paid',
  'withdrawn',
] as const;
export type ReimbursementState = (typeof REIMBURSEMENT_STATES)[number];

/** What a seat did with its step. */
export const REIMBURSEMENT_DECISIONS = ['approved', 'sent_back'] as const;
export type ReimbursementDecision = (typeof REIMBURSEMENT_DECISIONS)[number];

/**
 * The currencies a request may be in: each with two digits after the
 * point, so an amount is always kept as a whole number of cents or pence.
 * Never converted: a request is paid back in the currency it was spent in.
 */
export const REIMBURSEMENT_CURRENCIES = ['EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN'] as const;
export type ReimbursementCurrency = (typeof REIMBURSEMENT_CURRENCIES)[number];

/** The currency a workspace starts with until an admin picks another. */
export const REIMBURSEMENT_DEFAULT_CURRENCY: ReimbursementCurrency = 'EUR';

/** Digits after the point, for every allowed currency. */
const MINOR_DIGITS = 2;
const MINOR_PER_UNIT = 10 ** MINOR_DIGITS;

/** The most one request may ask for, in minor units: 100,000.00. */
export const REIMBURSEMENT_AMOUNT_MAX_MINOR = 10_000_000;
/** What a request was for, in a short line. */
export const REIMBURSEMENT_PURPOSE_MAX = 200;
/** Why a step sent a request back. */
export const REIMBURSEMENT_REASON_MAX = 500;
/** Receipts on one request. */
export const REIMBURSEMENT_RECEIPTS_MAX = 10;
/** Approving seats in a workspace's chain. */
export const REIMBURSEMENT_CHAIN_MAX = 5;
/** Requests one list or CSV holds at most. */
export const REIMBURSEMENT_LIST_MAX = 500;

export function isReimbursementCurrency(value: string): value is ReimbursementCurrency {
  return (REIMBURSEMENT_CURRENCIES as readonly string[]).includes(value);
}

/**
 * An amount as someone typed it, in minor units: "12", "12.5", "12,50",
 * "1,234.56" or "1.234,56". The last point or comma followed by one or two
 * digits is the decimal mark; any other is a thousands mark. Null for
 * anything else: nothing, zero, a minus sign, three decimals, letters, or
 * more than the most a request may ask for.
 */
export function parseAmount(typed: string): number | null {
  return parseMinorUpTo(typed, REIMBURSEMENT_AMOUNT_MAX_MINOR);
}

/** An amount as someone typed it, in minor units, read as `parseAmount` reads it, up to `max`. */
export function parseMinorUpTo(typed: string, max: number): number | null {
  const text = typed.replace(/[\s\u00a0\u202f]/g, '');
  if (!/^\d[\d.,]*$/.test(text)) return null;
  const decimal = /[.,](\d{1,2})$/.exec(text);
  const whole = decimal ? text.slice(0, decimal.index) : text;
  if (!/^\d{1,3}([.,]\d{3})*$|^\d+$/.test(whole)) return null;
  const units = Number(whole.replace(/[.,]/g, ''));
  const cents = decimal ? Number(decimal[1]!.padEnd(MINOR_DIGITS, '0')) : 0;
  const minor = units * MINOR_PER_UNIT + cents;
  if (!Number.isSafeInteger(minor) || minor <= 0 || minor > max) {
    return null;
  }
  return minor;
}

/** An amount in minor units as a plain number with a point: 1250 is "12.50". For a CSV. */
export function minorToDecimal(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  const whole = Math.abs(minor);
  const units = Math.trunc(whole / MINOR_PER_UNIT);
  const cents = String(whole % MINOR_PER_UNIT).padStart(MINOR_DIGITS, '0');
  return `${sign}${units}.${cents}`;
}

/** An amount for people to read, in their language: "€12.50", "12,50 €". */
export function formatAmount(minor: number, currency: string, locale: Locale = 'en'): string {
  const tag = locale === 'es' ? 'es-ES' : 'en-GB';
  try {
    return new Intl.NumberFormat(tag, { style: 'currency', currency }).format(
      minor / MINOR_PER_UNIT,
    );
  } catch {
    return `${minorToDecimal(minor)} ${currency}`;
  }
}

/**
 * Who may decide a step, or mark a request paid: the seat's holder today,
 * unless they filed the request or already approved an earlier step of
 * this round, or nobody holds the seat; then an owner or admin who did
 * neither. A requester never decides their own request, and one person
 * never approves it twice. Null when the person asking may not.
 */
export function stepDecider(asked: {
  /** Whoever holds the step's seat today, or null when nobody does. */
  holderId: string | null;
  requesterId: string | null;
  /** Who approved earlier steps of this round. */
  earlierApprovers: readonly string[];
  actorId: string;
  actorIsAdmin: boolean;
}): 'holder' | 'admin' | null {
  const { holderId, requesterId, earlierApprovers, actorId, actorIsAdmin } = asked;
  if (actorId === requesterId || earlierApprovers.includes(actorId)) return null;
  const holderMay =
    holderId !== null && holderId !== requesterId && !earlierApprovers.includes(holderId);
  if (holderMay) return actorId === holderId ? 'holder' : null;
  return actorIsAdmin ? 'admin' : null;
}

/** After a step's approval: the next step's position, or approved when it was the last. */
export function afterApproval(position: number, chainLength: number): number | 'approved' {
  return position + 1 >= chainLength ? 'approved' : position + 1;
}

/** Whether the requester may still change a request: a draft, or one sent back. */
export function requesterMayEdit(state: ReimbursementState): boolean {
  return state === 'draft' || state === 'sent_back';
}

/** Whether the requester may withdraw it: any time before it is approved. */
export function requesterMayWithdraw(state: ReimbursementState): boolean {
  return state === 'draft' || state === 'submitted' || state === 'sent_back';
}

/**
 * The default chain's seats, by name in either language as the templates
 * make them: the Treasurer, then the President. A workspace without them
 * sets its own chain.
 */
export const REIMBURSEMENT_DEFAULT_CHAIN: readonly (readonly string[])[] = [
  ['treasurer', 'tesorería', 'tesoreria', 'tesorero', 'tesorera'],
  ['president', 'presidencia', 'presidente', 'presidenta'],
];

/** Of the seats in use, the default chain's, in order: those found by name, as ids. */
export function defaultChain(seats: readonly { id: string; name: string }[]): string[] {
  return REIMBURSEMENT_DEFAULT_CHAIN.flatMap((names) => {
    const seat = seats.find((s) => names.includes(s.name.trim().toLowerCase()));
    return seat ? [seat.id] : [];
  });
}

/** A row of a treasurer's CSV: one approved or paid request. */
export type ReimbursementCsvRow = {
  spentOn: string;
  purpose: string;
  amountMinor: number;
  currency: string;
  state: ReimbursementState;
  requesterName: string;
  submittedOn: string | null;
  approvedOn: string | null;
  paidOn: string | null;
  /** Each seat that approved it, in order, with who held it then. */
  approvers: readonly { seatName: string; name: string }[];
};

const CSV_HEADER = [
  'Day spent',
  'Purpose',
  'Amount',
  'Currency',
  'Status',
  'Requester',
  'Submitted',
  'Approved',
  'Paid',
  'Approved by',
];

/** Approved and paid requests as CSV, with the amount as a number a spreadsheet can sum. */
export function reimbursementCsv(rows: readonly ReimbursementCsvRow[]): string {
  const lines = rows.map((row) => [
    row.spentOn,
    row.purpose,
    minorToDecimal(row.amountMinor),
    row.currency,
    row.state,
    row.requesterName,
    row.submittedOn ?? '',
    row.approvedOn ?? '',
    row.paidOn ?? '',
    row.approvers.map((step) => `${step.seatName}: ${step.name}`).join('; '),
  ]);
  return `${[CSV_HEADER, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
