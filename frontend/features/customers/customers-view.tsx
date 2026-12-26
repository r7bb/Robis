'use client';

import { CaretDownIcon, HandshakeIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref, issueHref } from '../../lib/links.ts';
import { moreRequests, requestCounts, sortCustomers } from './customer-model.ts';
import { type Customer, useCustomerRequests, useCustomers } from './use-customers.ts';

/**
 * The workspace's customers, most open requests first: each opens to the
 * issues it asked for, with their status, board and the note kept with the
 * request. Customers are named on an issue's Requested by; this page only
 * reads them, as anyone who sees that list may.
 */
export function CustomersView({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const customers = useCustomers(workspaceId);
  const list = sortCustomers(customers.data?.customers ?? []);

  if (customers.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('customers.listFailed')}
      </p>
    );
  }
  if (customers.isPending) return <LoadingRows />;
  if (list.length === 0) return <NoCustomers />;
  return (
    <ul className="space-y-2.5">
      {list.map((customer) => (
        <li key={customer.id} data-customer-row={customer.id}>
          <CustomerRow workspaceId={workspaceId} customer={customer} />
        </li>
      ))}
    </ul>
  );
}

function CustomerRow({ workspaceId, customer }: { workspaceId: string; customer: Customer }) {
  const { locale } = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const quiet = customer.openIssues === 0;
  return (
    <div className="rounded-xl border border-line/70 bg-raised shadow-card transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-line">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
        className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:px-5"
      >
        <span
          className={`min-w-0 flex-1 truncate text-sm font-medium ${quiet ? 'text-muted' : 'text-content'}`}
        >
          {customer.name}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-faint">
          {requestCounts(customer, locale)}
        </span>
        <CaretDownIcon
          aria-hidden="true"
          size={14}
          className={`shrink-0 text-faint transition-transform duration-[var(--micro)] ease-[var(--ease)] ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div id={panelId} hidden={!open} className="border-t border-line/60 px-4 py-3 sm:px-5">
        {open ? <CustomerRequestList workspaceId={workspaceId} customer={customer} /> : null}
      </div>
    </div>
  );
}

/** What one customer asked for: open work first, each issue with its board and the note. */
function CustomerRequestList({
  workspaceId,
  customer,
}: {
  workspaceId: string;
  customer: Customer;
}) {
  const { t, locale } = useT();
  const asked = useCustomerRequests(workspaceId, customer.id);

  if (asked.isPending) {
    return (
      <div className="space-y-1.5" aria-busy="true">
        <div className="h-4 w-2/3 animate-pulse rounded-md bg-surface motion-reduce:animate-none" />
        <div className="h-4 w-1/2 animate-pulse rounded-md bg-surface motion-reduce:animate-none" />
      </div>
    );
  }
  if (asked.isError) return <InlineError>{t('customers.requestsFailed')}</InlineError>;

  const { requests, total } = asked.data;
  if (requests.length === 0)
    return <p className="text-xs text-faint">{t('customers.noRequests')}</p>;
  const more = moreRequests(total, requests.length, locale);
  return (
    <div>
      <ul className="divide-y divide-line/50">
        {requests.map((request) => (
          <li key={request.issueId} data-customer-request={request.issueId} className="py-2">
            <div className="flex items-center gap-3">
              <Link
                href={issueHref(workspaceId, request.issueId)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                  {request.key}
                </span>
                <span className="min-w-0 flex-1 truncate text-content">{request.title}</span>
              </Link>
              <span className="shrink-0">
                <StatusBadge status={request.status} />
              </span>
            </div>
            <p className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 text-xs text-faint">
              <Link
                href={boardHref(workspaceId, request.projectId, {
                  filter: { customerId: customer.id },
                })}
                aria-label={t('customers.onBoard', {
                  board: request.projectName,
                  name: customer.name,
                })}
                className="shrink-0 rounded hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                {request.projectName}
              </Link>
              {request.note ? (
                <span className="min-w-0 break-words text-muted">{request.note}</span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
      {more ? <p className="mt-1.5 text-xs text-faint">{more}</p> : null}
    </div>
  );
}

/** Three quiet rows where the list will be, so the page does not jump as it fills. */
function LoadingRows() {
  return (
    <ul aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <li key={n} className="h-12 rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </ul>
  );
}

/** Where customers come from: an issue's Requested by. */
function NoCustomers() {
  const { t } = useT();
  return (
    <div
      data-empty="customers"
      className="rounded-xl border border-line/60 bg-raised px-5 py-6 text-center shadow-card sm:px-8 sm:py-9"
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-3 grid size-10 place-items-center rounded-lg border border-accent/25 bg-accent/10 text-accent-soft sm:mb-4"
      >
        <HandshakeIcon size={20} weight="duotone" />
      </span>
      <p className="text-balance text-sm font-semibold text-content">{t('customers.none')}</p>
      <p className="mx-auto mt-1.5 max-w-[46ch] text-pretty text-sm leading-relaxed text-muted">
        {t('customers.noneLead')}
      </p>
    </div>
  );
}
