'use client';

import type { WelcomeBrief } from '@robis/shared';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { briefBudgetWords, budgetDays } from '../budgets/budget-model.ts';
import { Part } from '../joining/catch-up-view.tsx';
import { localDayOf } from '../reimbursements/reimbursement-model.ts';
import { BRIEF_LINK, BRIEF_ROWS } from './brief-styles.ts';

/**
 * This term's budgets in the brief (organization mode): each with its days,
 * what is left of the planned spending or how far over, and the income
 * collected, so someone new to the paying seat starts from the numbers.
 * Left out where none is in use today; the Budget tab keeps the rest.
 */
export function BriefBudgets({ brief, workspaceId }: { brief: WelcomeBrief; workspaceId: string }) {
  const { t, locale } = useT();
  if (brief.budgets.length === 0) return null;
  const today = localDayOf(new Date());
  return (
    <Part id="brief-budget" title={t('brief.budget')}>
      <ul className={BRIEF_ROWS}>
        {brief.budgets.map((budget) => {
          const words = briefBudgetWords(budget, locale);
          return (
            <li key={budget.id} className="flex flex-col items-start gap-0.5 py-1.5">
              <Link href={`/workspaces/${workspaceId}/seats/budget`} className={BRIEF_LINK}>
                <span className="min-w-0 truncate">{budget.name}</span>
              </Link>
              <span className="text-xs text-muted">{budgetDays(budget, today, locale)}</span>
              <span className="text-xs tabular-nums text-content">{words.spending}</span>
              {words.income ? (
                <span className="text-xs tabular-nums text-muted">{words.income}</span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Part>
  );
}
