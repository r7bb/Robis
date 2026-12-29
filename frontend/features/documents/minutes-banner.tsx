'use client';

import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { MarkdownView } from './markdown-view.tsx';

/**
 * Approved minutes (O5), read only: a note saying so, with the meeting
 * they record, and their text as it reads. No live editor opens, so
 * nothing can be typed; the server refuses any edit anyway.
 */
export function ApprovedMinutes({
  workspaceId,
  meetingId,
  text,
  title,
}: {
  workspaceId: string;
  meetingId: string;
  text: string;
  title: string | null;
}) {
  const { t } = useT();
  return (
    <>
      <section
        data-print-hide=""
        aria-label={t('doc.minutes.label')}
        className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
      >
        <div className="min-w-0">
          <p className="text-sm font-medium text-content">{t('doc.minutes.approved')}</p>
          <p className="mt-0.5 text-xs text-muted">{t('doc.minutes.hint')}</p>
        </div>
        <Link
          href={`/workspaces/${workspaceId}/meetings#meeting-${meetingId}`}
          className="inline-flex min-h-6 items-center rounded text-xs text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('doc.minutes.meeting')}
        </Link>
      </section>
      <div className="mt-6">
        <MarkdownView text={text} title={title} />
      </div>
    </>
  );
}
