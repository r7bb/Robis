'use client';

import { CalendarCheckIcon } from '@phosphor-icons/react';
import { contracts, DOCUMENT_REVIEW_CHOICES } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { type ReviewFields, reviewDay, reviewedDay, reviewOf } from './review-model.ts';

type Ids = { workspaceId: string; documentId: string };

/** The answer is the document as it now stands: put it in both caches that hold it. */
function useReviewWrite({ workspaceId, documentId }: Ids) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: { everyMonths: number | null } | 'reviewed') =>
      change === 'reviewed'
        ? call(contracts['documents.reviewed'], { params: { workspaceId, documentId }, body: {} })
        : call(contracts['documents.review'], {
            params: { workspaceId, documentId },
            body: change,
          }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['document', workspaceId, documentId] }),
        queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] }),
      ]);
    },
  });
}

function failure(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * Under the title of a document that is reviewed: when it was last
 * reviewed and by whom, and when the next review is due, marked when that
 * is soon or past. Whoever may edit it can mark it reviewed. Nothing at
 * all for a document that is not reviewed.
 */
export function ReviewLine({
  workspaceId,
  documentId,
  document,
  canEdit,
}: Ids & {
  document: (ReviewFields & { reviewedByName?: string | null }) | undefined;
  canEdit: boolean;
}) {
  const { t } = useT();
  const write = useReviewWrite({ workspaceId, documentId });
  const review = reviewOf(document, localToday());
  if (!review) return null;
  const due = reviewDay(review.dueOn);
  const last = review.reviewedAt
    ? document?.reviewedByName
      ? t('docReview.lastBy', {
          day: reviewedDay(review.reviewedAt),
          name: document.reviewedByName,
        })
      : t('docReview.last', { day: reviewedDay(review.reviewedAt) })
    : t('docReview.never');
  const next =
    review.standing === 'due'
      ? t('docReview.overdue', { day: due })
      : t('docReview.next', { day: due });
  const error = failure(write.error, t('docReview.failed'));

  return (
    <div
      data-doc-review={review.standing}
      data-print-hide=""
      className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"
    >
      <CalendarCheckIcon
        aria-hidden="true"
        size={14}
        className={review.standing === 'due' ? 'text-danger-soft' : 'text-faint'}
      />
      <span>{last}</span>
      <span className={review.standing === 'ok' ? '' : 'font-medium text-content'}>{next}</span>
      {canEdit ? (
        <button
          type="button"
          data-doc-reviewed=""
          disabled={write.isPending}
          onClick={() => write.mutate('reviewed')}
          className="inline-flex min-h-6 items-center rounded px-1 font-medium text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60"
        >
          {t('docReview.markReviewed')}
        </button>
      ) : null}
      {error ? <InlineError>{error}</InlineError> : null}
    </div>
  );
}

/**
 * Review dates…, under a document's More: how often it is read again, in
 * a dialog, or not at all. Changing the months keeps the cycle's start.
 */
export function ReviewChoice({
  workspaceId,
  documentId,
  everyMonths,
}: Ids & { everyMonths: number | null }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-doc-review-choice=""
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('docReview.menu')}
      </button>
      {open ? (
        <ToolDialog title={t('docReview.title')} onClose={() => setOpen(false)}>
          <ReviewMonths
            workspaceId={workspaceId}
            documentId={documentId}
            everyMonths={everyMonths}
            onDone={() => setOpen(false)}
          />
        </ToolDialog>
      ) : null}
    </>
  );
}

function ReviewMonths({
  workspaceId,
  documentId,
  everyMonths,
  onDone,
}: Ids & { everyMonths: number | null; onDone: () => void }) {
  const { t, plural } = useT();
  const label = useId();
  const write = useReviewWrite({ workspaceId, documentId });
  // A cycle set through the API to a month not offered still shows as chosen.
  const choices: readonly number[] =
    everyMonths === null || (DOCUMENT_REVIEW_CHOICES as readonly number[]).includes(everyMonths)
      ? DOCUMENT_REVIEW_CHOICES
      : [...DOCUMENT_REVIEW_CHOICES, everyMonths].sort((a, b) => a - b);
  const error = failure(write.error, t('docReview.failed'));

  return (
    <div className="space-y-2">
      <label htmlFor={label} className="block text-xs text-muted">
        {t('docReview.label')}
      </label>
      <select
        id={label}
        data-doc-review-months=""
        value={everyMonths ?? ''}
        disabled={write.isPending}
        onChange={(event) =>
          write.mutate(
            { everyMonths: event.target.value ? Number(event.target.value) : null },
            { onSuccess: onDone },
          )
        }
        className="w-full min-w-0 rounded-md border border-line bg-surface px-2 py-2 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60 sm:py-1.5 sm:text-sm"
      >
        <option value="">{t('docReview.off')}</option>
        {choices.map((months) => (
          <option key={months} value={months}>
            {plural('docReview.every', months)}
          </option>
        ))}
      </select>
      <p className="text-xs text-faint">{t('docReview.help')}</p>
      {error ? <InlineError>{error}</InlineError> : null}
    </div>
  );
}
