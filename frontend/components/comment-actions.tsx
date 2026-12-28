'use client';

import { PinToggle } from '../features/issues/pinned-comment.tsx';
import { useT } from '../lib/i18n/locale-context.tsx';
import { quotePreview } from '../lib/quote-preview.ts';
import { CommentReact } from './comment-reactions.tsx';
import { CopyCommentLink, CopyCommentText } from './copy-comment-link.tsx';
import { DeleteButton } from './delete-button.tsx';
import { OverflowBar } from './overflow-bar.tsx';

/**
 * How many of a comment's actions show in its row: only Edit, on your own.
 * Copy link, Pin and Copy text wait in More, so a thread is not a column
 * of the same small words on every comment (UI review 3, finding 6). A
 * pinned comment still says so by its mark beside the time.
 */
function inRow(editable: boolean): number {
  return editable ? 1 : 0;
}

/**
 * A comment's actions, after its time: Edit on your own, the rest in More; React as a face (CommentReact); then Delete on your own.
 */
export function CommentActions({
  workspaceId,
  issueId,
  comment,
  mine,
  editing,
  canPin,
  canReact,
  pinning,
  onPin,
  onEdit,
  onDelete,
}: {
  workspaceId: string;
  issueId: string;
  comment: { id: string; body: string; pinnedAt?: string | null };
  /** Written by the reader, who alone may edit or delete it here. */
  mine: boolean;
  /** Being edited now, so Edit is not offered again. */
  editing: boolean;
  canPin: boolean;
  canReact: boolean;
  pinning: boolean;
  onPin: () => void;
  onEdit: () => void;
  onDelete: () => Promise<void>;
}) {
  const { t } = useT();
  const editable = mine && !editing;
  return (
    <>
      <OverflowBar
        label={t('comment.actions')}
        moreLabel={t('comment.moreActions')}
        atMost={inRow(editable)}
      >
        {/* Own comments only; the API also refuses others unless you
            are an admin, so this just avoids offering a dead control. */}
        {editable ? (
          <button
            type="button"
            onClick={onEdit}
            className="-my-1 rounded px-1.5 py-0.5 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            aria-label={t('comment.editYours')}
          >
            {t('comment.edit')}
          </button>
        ) : null}
        <CopyCommentLink workspaceId={workspaceId} issueId={issueId} commentId={comment.id} />
        <PinToggle
          allowed={canPin}
          pinned={Boolean(comment.pinnedAt)}
          busy={pinning}
          onToggle={onPin}
        />
        {/* Past `atMost`: always in More. */}
        <CopyCommentText body={comment.body} />
      </OverflowBar>
      {canReact ? (
        <CommentReact workspaceId={workspaceId} issueId={issueId} commentId={comment.id} />
      ) : null}
      {/* The slot stays when Delete does not, so every row ends in the same place. */}
      <span className="flex w-6 shrink-0 justify-end">
        <DeleteButton
          allowed={mine}
          kind="comment"
          name={quotePreview(comment.body)}
          onConfirm={onDelete}
          className="-my-1"
        />
      </span>
    </>
  );
}
