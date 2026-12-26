'use client';

import type { IssueStatus } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLabel } from '../../lib/status-names.ts';
import { allStatusTimes, type StatusTime } from '../../lib/status-times.ts';
import { formatExact } from '../../lib/time.ts';
import { spanInWords, timeInStatus } from '../../lib/time-in-status.ts';

/**
 * How long the issue has been in its status, under the status itself. Once
 * it has been somewhere else too, the line opens to the time spent in each
 * status all told, longest first, so a long wait in review shows even after
 * the issue has moved on.
 */
export function StatusSince({
  since,
  status,
  earlier = [],
}: {
  since: string | undefined;
  status: IssueStatus;
  earlier?: readonly StatusTime[];
}) {
  const { t, locale } = useT();
  if (!since) return null;
  const line = (
    <time
      dateTime={new Date(since).toISOString()}
      title={t('issue.since', { when: formatExact(since) })}
    >
      {t('issue.forSpan', { span: timeInStatus(since, new Date(), locale) })}
    </time>
  );
  if (earlier.length === 0) {
    return <span className="mt-1 block text-xs tabular-nums text-muted">{line}</span>;
  }

  const times = allStatusTimes(earlier, { status, since });
  return (
    <details className="group mt-1 text-xs tabular-nums text-muted">
      <summary className="cursor-pointer select-none rounded-sm underline-offset-4 transition-colors hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {line}
      </summary>
      <dl aria-label={t('issue.timeInEach')} className="mt-1.5 space-y-0.5">
        {times.map((time) => (
          <div key={time.status} className="flex justify-between gap-3">
            <dt className={time.status === status ? 'text-content' : undefined}>
              {statusLabel(time.status, locale)}
            </dt>
            <dd>{spanInWords(time.ms, locale)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
