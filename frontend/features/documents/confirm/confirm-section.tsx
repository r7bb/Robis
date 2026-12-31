'use client';

import { CheckCircleIcon, SealCheckIcon } from '@phosphor-icons/react';
import { useId } from 'react';
import { Button, InlineError } from '../../../components/ui/primitives.tsx';
import { ApiError } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { reviewDay, reviewedDay } from '../review-model.ts';
import { ConfirmManager } from './confirm-manager.tsx';
import { sectionParts } from './confirm-model.ts';
import { type ConfirmRound, useConfirmAction, useConfirmRound } from './use-confirmations.ts';

type Ids = { workspaceId: string; documentId: string };

/**
 * Read and confirm, under a published document's head: for someone asked,
 * who asked them and the button to confirm they have read it (or that they
 * did); for whoever may manage it, the round's progress and who has
 * confirmed. Nothing at all where neither applies, and nothing on paper.
 */
export function ConfirmSection({ workspaceId, documentId, draft }: Ids & { draft: boolean }) {
  const { t } = useT();
  const headingId = useId();
  const ids = { workspaceId, documentId };
  const answer = useConfirmRound(ids, !draft);
  const parts = sectionParts(answer.data, draft);
  const round = answer.data?.round;
  if (!round || (parts.viewer === 'none' && parts.manager === 'none')) return null;
  const managing = parts.manager === 'open' || parts.manager === 'closed';

  return (
    <section
      aria-labelledby={headingId}
      data-doc-confirm={parts.viewer}
      data-print-hide=""
      className="mt-4 space-y-3 rounded-lg border border-line/70 bg-surface p-3 sm:p-4"
    >
      <h2 id={headingId} className="flex items-center gap-1.5 text-xs font-medium text-muted">
        <SealCheckIcon aria-hidden="true" size={16} className="text-faint" />
        {t('docConfirm.heading')}
      </h2>
      {parts.viewer !== 'none' ? <ViewerPart ids={ids} round={round} /> : null}
      {managing ? <ConfirmManager ids={ids} round={round} /> : null}
    </section>
  );
}

function failure(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : fallback;
}

/** The asked person's own part: who asked, by when, and I have read this; or that they did. */
function ViewerPart({ ids, round }: { ids: Ids; round: ConfirmRound }) {
  const { t } = useT();
  const act = useConfirmAction(ids);
  if (round.me.confirmedAt) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-content">
        <CheckCircleIcon aria-hidden="true" size={16} weight="fill" className="text-accent-soft" />
        {t('docConfirm.youConfirmed', { day: reviewedDay(round.me.confirmedAt) })}
      </p>
    );
  }
  const asked = round.askedByName
    ? t('docConfirm.askedYou', { name: round.askedByName })
    : t('docConfirm.askedYouPlain');
  const error = failure(act.error, t('docConfirm.failed'));
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="min-w-0 flex-1 basis-56 text-sm text-content">
        {asked}
        {round.dueOn ? (
          <span className="text-muted">
            {' '}
            {t('docConfirm.dueBy', { day: reviewDay(round.dueOn) })}
          </span>
        ) : null}
      </p>
      <Button
        variant="primary"
        size="sm"
        className="min-h-6"
        data-doc-confirm-button=""
        disabled={act.isPending}
        onClick={() => act.mutate({ kind: 'confirm' })}
      >
        {act.isPending ? t('docConfirm.confirming') : t('docConfirm.confirm')}
      </Button>
      {error ? <InlineError>{error}</InlineError> : null}
    </div>
  );
}
