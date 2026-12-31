'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Pill } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';
import { localDay, orgDay } from '../org-dates/org-date-model.ts';
import { useSeats } from '../seats/use-seats.ts';
import { documentsQuery } from './documents-query.ts';
import { type DocumentReview, reviewRegister } from './review-model.ts';

/**
 * The review register, under the organization calendar: every document
 * read again on a cycle (a policy, the rules, a budget), the one due first
 * at the top, with the seat that owns it, its next review and its last.
 */
export function ReviewRegister({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const documents = useQuery(documentsQuery(workspaceId));
  const seats = useSeats(workspaceId);
  const seatName = new Map((seats.data?.seats ?? []).map((seat) => [seat.id, seat.name]));
  const today = localDay(new Date());
  const rows = reviewRegister(documents.data?.documents ?? [], today);

  return (
    <section aria-labelledby="review-register" className="mt-10">
      <h2 id="review-register" className="text-base font-semibold text-content">
        {t('docReview.register.heading')}
      </h2>
      <p className="mt-1 text-pretty text-sm text-muted">{t('docReview.register.lead')}</p>
      {documents.isError ? (
        <p role="alert" className="mt-3 text-sm text-danger-soft">
          {t('docReview.register.failed')}
        </p>
      ) : documents.isPending ? (
        <div
          aria-hidden="true"
          className="mt-3 h-14 rounded-xl border border-line/50 bg-raised/60"
        />
      ) : rows.length === 0 ? (
        <p data-empty="review-register" className="mt-3 text-pretty text-sm text-faint">
          {t('docReview.register.empty')}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
          {rows.map(({ doc, review }) => (
            <RegisterRow
              key={doc.id}
              href={documentHref(workspaceId, doc.id)}
              title={doc.title}
              seat={doc.ownerSeatId ? (seatName.get(doc.ownerSeatId) ?? null) : null}
              review={review}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** One document: its title and owner, how often, its next review and its last. */
function RegisterRow({
  href,
  title,
  seat,
  review,
}: {
  href: string;
  title: string;
  seat: string | null;
  review: DocumentReview;
}) {
  const { t, plural, locale } = useT();
  return (
    <li data-review-row="" className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <Link
          href={href}
          className="inline-flex min-h-6 max-w-full items-center rounded text-sm font-medium text-content underline-offset-2 hover:underline"
        >
          <span className="truncate">{title}</span>
        </Link>
        <p className="mt-0.5 text-xs text-muted">
          {plural('docReview.every', review.everyMonths)}
          {seat ? ` · ${seat}` : null}
        </p>
      </div>
      <dl className="grid min-w-0 basis-56 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
        <dt className="text-faint">{t('docReview.register.next')}</dt>
        <dd className="tabular-nums text-content">
          <time dateTime={review.dueOn}>{orgDay(review.dueOn, locale)}</time>
        </dd>
        <dt className="text-faint">{t('docReview.register.last')}</dt>
        <dd className="tabular-nums text-content">
          {review.reviewedAt ? (
            <time dateTime={review.reviewedAt}>
              {orgDay(localDay(new Date(review.reviewedAt)), locale)}
            </time>
          ) : (
            t('docReview.register.notYet')
          )}
        </dd>
      </dl>
      {review.standing === 'ok' ? null : (
        <div className="shrink-0">
          <Pill tone={review.standing === 'due' ? 'accent' : 'muted'}>
            {t(review.standing === 'due' ? 'docReview.dueMark' : 'docReview.register.soon')}
          </Pill>
        </div>
      )}
    </li>
  );
}
