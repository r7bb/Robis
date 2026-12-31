'use client';

import { ShieldWarningIcon } from '@phosphor-icons/react';
import type { contracts, ResponseOf } from '@robis/shared';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { riskHref } from './risk-model.ts';

type Reduced = ResponseOf<(typeof contracts)['issues.get']>['issue']['risks'][number];

/**
 * On an issue's page, a quiet line for each risk it reduces: "Reduces
 * RISK-3: Supplier fails", to the risk's page. Nothing when it reduces none.
 */
export function IssueRisks({
  workspaceId,
  risks,
}: {
  workspaceId: string;
  risks: readonly Reduced[];
}) {
  const { t } = useT();
  if (risks.length === 0) return null;
  return (
    <ul className="mt-1.5 space-y-0.5">
      {risks.map((risk) => (
        <li key={risk.id}>
          <Link
            href={riskHref(workspaceId, risk.id)}
            className="inline-flex max-w-full items-baseline gap-1.5 rounded text-xs text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            <ShieldWarningIcon size={12} aria-hidden="true" className="shrink-0 self-center" />
            <span className="min-w-0 break-words">
              {t('risks.issues.reduces', { key: risk.key, title: risk.title })}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
