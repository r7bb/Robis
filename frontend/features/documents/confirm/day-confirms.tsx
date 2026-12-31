'use client';

import { SealCheckIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../../lib/links.ts';
import { localDay } from '../../org-dates/org-date-model.ts';
import { reviewDay } from '../review-model.ts';
import { dayStanding } from './confirm-model.ts';
import { useMyConfirms } from './use-confirmations.ts';

/**
 * To confirm on Your day: the documents you are asked to confirm you have
 * read and have not, in every workspace, the soonest due first, below the
 * reviews and in their style. Each row opens the document, where I have
 * read this takes it off here. Nothing at all when there are none.
 */
export function DayConfirms({ now }: { now: Date | null }) {
  const { t } = useT();
  const today = now ? localDay(now) : null;
  const mine = useMyConfirms(today !== null);
  const list = mine.data?.documents ?? [];
  if (!today || list.length === 0) return null;
  return (
    <section aria-label={t('docConfirm.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {list.map((doc) => (
          <DayConfirmRow key={doc.roundId} doc={doc} today={today} />
        ))}
      </ul>
    </section>
  );
}

type ToConfirm = NonNullable<ReturnType<typeof useMyConfirms>['data']>['documents'][number];

/** One document to confirm: a link to it, and by when, marked once past its day. */
function DayConfirmRow({ doc, today }: { doc: ToConfirm; today: string }) {
  const { t } = useT();
  const late = dayStanding(doc.dueOn, today) === 'overdue';
  return (
    <li
      data-day-confirm={doc.documentId}
      className={`relative flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors ${
        late ? 'bg-accent/10 hover:bg-accent/15' : 'bg-content/[0.03] hover:bg-content/[0.07]'
      }`}
    >
      <SealCheckIcon
        aria-hidden="true"
        size={16}
        weight={late ? 'fill' : 'regular'}
        className={`mt-0.5 shrink-0 ${late ? 'text-accent-soft' : 'text-muted'}`}
      />
      <span className="min-w-0 flex-1">
        <Link
          href={documentHref(doc.workspaceId, doc.documentId)}
          className="block truncate rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
        >
          {t('docConfirm.day.title', { title: doc.title })}
        </Link>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {doc.dueOn
            ? t(late ? 'docConfirm.day.overdue' : 'docConfirm.day.due', {
                day: reviewDay(doc.dueOn),
                workspace: doc.workspaceName,
              })
            : doc.workspaceName}
        </span>
      </span>
    </li>
  );
}
