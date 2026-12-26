'use client';

import { commentLink } from '../features/issues/share-link.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { shareLabel } from '../lib/share-way.ts';
import { useCopy } from '../lib/use-copy.ts';
import { useShare } from '../lib/use-share.ts';

/** A link to one comment, which opens the issue scrolled to it and marked: shared on a phone, copied elsewhere. */
export function CopyCommentLink({
  workspaceId,
  issueId,
  commentId,
}: {
  workspaceId: string;
  issueId: string;
  commentId: string;
}) {
  const { locale } = useT();
  const { way, said, share } = useShare();
  return (
    <button
      type="button"
      onClick={() =>
        void share(commentLink(window.location.origin, workspaceId, issueId, commentId))
      }
      className="-my-1 rounded px-1.5 py-0.5 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">{shareLabel(said, way, undefined, locale)}</span>
    </button>
  );
}

/** Copy a comment's words as written, without picking them out by hand. */
export function CopyCommentText({ body }: { body: string }) {
  const { t } = useT();
  const { said, copy } = useCopy();
  if (!body.trim()) return null;
  return (
    <button
      type="button"
      onClick={() => void copy(body)}
      className="-my-1 rounded px-1.5 py-0.5 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">
        {said === 'copied'
          ? t('copy.copied')
          : said === 'failed'
            ? t('copy.failed')
            : t('copy.text')}
      </span>
    </button>
  );
}
