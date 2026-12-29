'use client';

import { formatAmount } from '@robis/shared';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { localDayOf, statusLine } from './reimbursement-model.ts';
import type { ReimbursementSummary } from './use-reimbursements.ts';

/** A list's request as its status line needs it. */
export function factsOf(request: ReimbursementSummary) {
  return {
    state: request.state,
    waitingOn: request.waitingOn
      ? {
          seatName: request.waitingOn.seatName,
          sinceDay: localDayOf(new Date(request.waitingOn.since)),
        }
      : null,
    paidOn: request.paidOn,
    requesterName: request.requester.name,
  };
}

/**
 * Requests as a list: what each was for, the amount, who asked when it is
 * not the reader, and where it stands, each a link to its page. Stacked on
 * a phone, a row on wider screens.
 */
export function ReimbursementList({
  workspaceId,
  requests,
  meId,
  empty,
}: {
  workspaceId: string;
  requests: readonly ReimbursementSummary[];
  meId: string | null;
  empty: string;
}) {
  const { t, locale } = useT();
  const today = localDayOf(new Date());
  if (requests.length === 0) {
    return (
      <p className="rounded-xl border border-line/60 bg-raised px-4 py-5 text-sm text-muted shadow-card">
        {empty}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
      {requests.map((request) => {
        const mine = request.requester.id === meId;
        return (
          <li key={request.id}>
            <Link
              href={`/workspaces/${workspaceId}/seats/reimbursements/${request.id}`}
              className="flex flex-col gap-1 px-4 py-3 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft sm:flex-row sm:items-baseline sm:gap-4"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-content">
                  {request.purpose}
                </span>
                <span className="mt-0.5 block text-xs text-muted">
                  {statusLine(factsOf(request), { mine, today, locale })}
                  {mine ? null : ` · ${request.requester.name ?? t('reimburse.formerMember')}`}
                </span>
              </span>
              <span className="shrink-0 text-sm tabular-nums text-content">
                {formatAmount(request.amountMinor, request.currency, locale)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
