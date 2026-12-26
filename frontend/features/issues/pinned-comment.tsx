'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';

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
  const { t } = useT();
  if (!comment) return null;
  return (
    <aside
      aria-label={t('comment.pinnedLabel')}
      className="mt-3 rounded-lg border border-accent-soft/40 bg-raised px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
        <span className="font-medium text-content">{t('comment.pinned')}</span>
        <span className="min-w-0 truncate">
          {comment.authorName}
          {comment.pinnedByName ? t('comment.pinnedBy', { name: comment.pinnedByName }) : ''}
        </span>
        <span className="ml-auto flex items-center gap-3">
          <a href={`#comment-${comment.id}`} className={QUIET}>
            {t('comment.goTo')}
          </a>
          {onUnpin ? (
            <button type="button" className={QUIET} onClick={onUnpin} disabled={unpinning}>
              {unpinning ? t('comment.unpinning') : t('comment.unpin')}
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
  const { t } = useT();
  if (!allowed) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={busy}
      className={PIN_BUTTON}
      aria-label={pinned ? t('comment.unpinLabel') : t('comment.pinLabel')}
    >
      {pinned ? t('comment.unpin') : t('comment.pin')}
    </button>
  );
}

/** The word beside a pinned comment's time, in the thread. */
export function PinnedMark({ pinnedAt }: { pinnedAt: string | null | undefined }) {
  const { t } = useT();
  return pinnedAt ? <span className="text-xs text-faint">{t('comment.pinned')}</span> : null;
}
