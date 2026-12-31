'use client';

import { reviewIsDue } from '@robis/shared';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reviewDay } from '../documents/review-model.ts';
import { riskHref } from './risk-model.ts';
import { RiskScore, RiskStatusBadge } from './risk-parts.tsx';
import type { Risk } from './use-risks.ts';

const HEAD = 'px-3 py-2 font-medium sm:px-4';
const CELL = 'px-3 py-2.5 sm:px-4';

/**
 * The register as a table, in the order the API sends it: the highest
 * score first. Each row's key and title open the risk. On a phone the
 * owner, status and review day fold under the title, so nothing scrolls
 * sideways.
 */
export function RiskTable({
  workspaceId,
  risks,
  today,
}: {
  workspaceId: string;
  risks: readonly Risk[];
  today: string;
}) {
  const { t } = useT();
  return (
    <div className="rounded-xl border border-line/70 bg-raised shadow-card">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t('risks.caption')}</caption>
        <thead className="border-b border-line/60 text-xs text-muted">
          <tr>
            <th scope="col" className={HEAD}>
              {t('risks.col.risk')}
            </th>
            <th scope="col" className={`${HEAD} text-right sm:text-left`}>
              {t('risks.col.score')}
            </th>
            <th scope="col" className={`${HEAD} hidden sm:table-cell`}>
              {t('risks.col.owner')}
            </th>
            <th scope="col" className={`${HEAD} hidden sm:table-cell`}>
              {t('risks.col.status')}
            </th>
            <th scope="col" className={`${HEAD} hidden sm:table-cell`}>
              {t('risks.col.review')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/50">
          {risks.map((risk) => (
            <RiskRow key={risk.id} workspaceId={workspaceId} risk={risk} today={today} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RiskRow({ workspaceId, risk, today }: { workspaceId: string; risk: Risk; today: string }) {
  const { t } = useT();
  const owner = risk.ownerName ?? t('risks.noOwner');
  return (
    <tr data-risk={risk.key} className="align-top">
      <th scope="row" className={`${CELL} min-w-0 font-normal`}>
        <Link
          href={riskHref(workspaceId, risk.id)}
          className="group block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <span className="block font-mono text-xs tabular-nums text-faint">{risk.key}</span>
          <span className="block break-words font-medium text-content group-hover:underline">
            {risk.title}
          </span>
        </Link>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted sm:hidden">
          <RiskStatusBadge status={risk.status} />
          <span className="break-words">{owner}</span>
          {risk.reviewOn ? <Review day={risk.reviewOn} due={reviewIsDue(risk, today)} /> : null}
        </span>
      </th>
      <td className={`${CELL} text-right sm:text-left`}>
        <RiskScore likelihood={risk.likelihood} impact={risk.impact} />
      </td>
      <td className={`${CELL} hidden break-words text-content sm:table-cell`}>{owner}</td>
      <td className={`${CELL} hidden sm:table-cell`}>
        <RiskStatusBadge status={risk.status} />
      </td>
      <td className={`${CELL} hidden whitespace-nowrap sm:table-cell`}>
        {risk.reviewOn ? (
          <Review day={risk.reviewOn} due={reviewIsDue(risk, today)} />
        ) : (
          <span className="text-faint">{t('risks.noReview')}</span>
        )}
      </td>
    </tr>
  );
}

/** A review day, said to be due once it has come, in words as well as weight. */
function Review({ day, due }: { day: string; due: boolean }) {
  const { t } = useT();
  return (
    <span className={`tabular-nums ${due ? 'font-medium text-content' : 'text-muted'}`}>
      {reviewDay(day)}
      {due ? <span className="ml-1.5 text-xs font-medium">{t('risks.reviewDue')}</span> : null}
    </span>
  );
}
