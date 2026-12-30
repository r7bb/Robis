'use client';

import type { WelcomeBrief } from '@robis/shared';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ownStatusLine, periodWords } from '../dues/dues-model.ts';
import { Part } from '../joining/catch-up-view.tsx';
import { localDayOf } from '../reimbursements/reimbursement-model.ts';
import { BRIEF_LINK, BRIEF_ROW, BRIEF_ROWS } from './brief-styles.ts';

/**
 * The brief's dues (organization mode): each period in use with what it
 * costs, and the reader's own line, paid on a day, waived, or who to ask.
 * Left out where there are none; the dues page keeps the rest.
 */
export function BriefDues({ brief, workspaceId }: { brief: WelcomeBrief; workspaceId: string }) {
  const { t, locale } = useT();
  const { periods, payingSeat } = brief.dues;
  if (periods.length === 0) return null;
  const today = localDayOf(new Date());
  return (
    <Part id="brief-dues" title={t('brief.dues')}>
      <ul className={BRIEF_ROWS}>
        {periods.map((period) => (
          <li key={period.id} className={`${BRIEF_ROW} flex-wrap justify-between`}>
            <span className="min-w-0">
              <Link href={`/workspaces/${workspaceId}/seats/dues`} className={BRIEF_LINK}>
                <span className="min-w-0 truncate">{period.name}</span>
              </Link>
              <span className="block text-xs tabular-nums text-muted">
                {periodWords(period, today, locale)}
              </span>
            </span>
            <span className="text-xs text-muted">
              {ownStatusLine(
                period.mine
                  ? {
                      status: period.mine.status,
                      markedOn: localDayOf(new Date(period.mine.markedAt)),
                    }
                  : null,
                { today, payingSeat, locale },
              )}
            </span>
          </li>
        ))}
      </ul>
    </Part>
  );
}
