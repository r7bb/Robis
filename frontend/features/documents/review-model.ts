import { type ReviewStanding, reviewDueOn, reviewStanding } from '@robis/shared';
import { localToday } from '../../lib/due-date.ts';
import { dateFormat } from '../../lib/i18n/format.ts';

/** A document's review dates, as the API sends them on every document. */
export type ReviewFields = {
  reviewMonths: number | null;
  reviewFrom: string | null;
  reviewedAt: string | null;
};

export type DocumentReview = {
  everyMonths: number;
  /** YYYY-MM-DD, the day the next review is due. */
  dueOn: string;
  standing: ReviewStanding;
  reviewedAt: string | null;
};

/** Where a document's review stands on `today`, or null when it is not reviewed. */
export function reviewOf(doc: ReviewFields | undefined, today: string): DocumentReview | null {
  if (!doc || doc.reviewMonths === null || doc.reviewFrom === null) return null;
  // Counted from the reader's own day the cycle started, as `today` is.
  const dueOn = reviewDueOn(localToday(new Date(doc.reviewFrom)), doc.reviewMonths);
  return {
    everyMonths: doc.reviewMonths,
    dueOn,
    standing: reviewStanding(dueOn, today),
    reviewedAt: doc.reviewedAt,
  };
}

/** A calendar day, as 3 Sep 2027 in the reader's language; never shifted by their clock. */
export function reviewDay(day: string): string {
  return dateFormat({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/** The day a review was made, from its instant, as the reader's own day. */
export function reviewedDay(at: string): string {
  return dateFormat({ day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(at));
}

/** Of documents with a review cycle, those past their day or coming up on `today`, soonest first. */
export function reviewsComingUp<T extends ReviewFields>(
  docs: readonly T[],
  today: string,
): { doc: T; review: DocumentReview }[] {
  return docs
    .flatMap((doc) => {
      const review = reviewOf(doc, today);
      return review && review.standing !== 'ok' ? [{ doc, review }] : [];
    })
    .sort((a, b) => a.review.dueOn.localeCompare(b.review.dueOn));
}

/**
 * The review register: every published document on a review cycle, the
 * one due first at the top, each with where it stands on `today`.
 */
export function reviewRegister<T extends ReviewFields & { draft: boolean }>(
  docs: readonly T[],
  today: string,
): { doc: T; review: DocumentReview }[] {
  return docs
    .flatMap((doc) => {
      const review = doc.draft ? null : reviewOf(doc, today);
      return review ? [{ doc, review }] : [];
    })
    .sort((a, b) => a.review.dueOn.localeCompare(b.review.dueOn));
}
