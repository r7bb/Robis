'use client';

/**
 * The comment pinned to the top of an issue: who wrote it, who pinned it,
 * its first words, and a link down to it in the thread. A shortcut to the
 * answer a long thread came to, not a second copy of it.
 */

/** Enough for two lines on a wide screen; the clamp ends it neatly. */
const PREVIEW_MAX = 280;

const QUIET =
  'rounded text-xs text-faint underline-offset-2 transition-colors hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

type Pinned = {
  id: string;
  body: string;
  authorName: string;
  pinnedByName: string | null;
};

export function PinnedComment({
  comment,
  onUnpin,
  unpinning,
}: {
  /** The pinned comment, if the issue has one. */
  comment: Pinned | undefined;
  /** Present for whoever may change the issue. */
  onUnpin?: () => void;
  unpinning?: boolean;
}) {
  if (!comment) return null;
  return (
    <aside
      aria-label="Pinned comment"
      className="mt-3 rounded-lg border border-accent-soft/40 bg-raised px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
        <span className="font-medium text-content">Pinned</span>
        <span className="min-w-0 truncate">
          {comment.authorName}
          {comment.pinnedByName ? `, pinned by ${comment.pinnedByName}` : ''}
        </span>
        <span className="ml-auto flex items-center gap-3">
          <a href={`#comment-${comment.id}`} className={QUIET}>
            Go to it
          </a>
          {onUnpin ? (
            <button type="button" className={QUIET} onClick={onUnpin} disabled={unpinning}>
              {unpinning ? 'Unpinning…' : 'Unpin'}
            </button>
          ) : null}
        </span>
      </div>
      <p className="mt-1.5 line-clamp-2 break-words text-sm text-muted">
        {comment.body.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_MAX)}
      </p>
    </aside>
  );
}

const PIN_BUTTON =
  '-my-1 rounded px-1.5 py-0.5 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/** Pin or Unpin, in a comment's actions, for whoever may change the issue. */
export function PinToggle({
  allowed,
  pinned,
  busy,
  onToggle,
}: {
  allowed: boolean;
  pinned: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  if (!allowed) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={busy}
      className={PIN_BUTTON}
      aria-label={pinned ? 'Unpin this comment' : 'Pin this comment to the top'}
    >
      {pinned ? 'Unpin' : 'Pin'}
    </button>
  );
}

/** The word beside a pinned comment's time, in the thread. */
export function PinnedMark({ pinnedAt }: { pinnedAt: string | null | undefined }) {
  return pinnedAt ? <span className="text-xs text-faint">Pinned</span> : null;
}
