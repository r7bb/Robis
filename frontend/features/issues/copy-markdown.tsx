'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';
import { issueLink, markdownLink } from './share-link.ts';

/** Copy the issue as a Markdown link, its key and title, for a doc or a pull request. */
export function CopyMarkdown({
  workspaceId,
  issueId,
  issueKey,
  title,
}: {
  workspaceId: string;
  issueId: string;
  issueKey: string;
  title: string;
}) {
  const { t } = useT();
  const { said, copy } = useCopy();
  const link = () =>
    markdownLink(issueKey, title, issueLink(window.location.origin, workspaceId, issueId));
  return (
    <button
      type="button"
      onClick={() => void copy(link())}
      className="hidden rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:inline-block"
    >
      <span aria-live="polite">
        {said === 'copied'
          ? t('copy.markdownCopied')
          : said === 'failed'
            ? t('copy.failed')
            : t('copy.markdown')}
      </span>
    </button>
  );
}
