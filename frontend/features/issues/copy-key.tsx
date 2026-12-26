'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';

/**
 * The issue's key (REL-4), copied when pressed: the shortest way to name it
 * in chat, a commit or a call, where a key becomes a link to it again.
 */
export function CopyKey({
  issueKey,
  className = 'mr-auto text-xs text-faint',
}: {
  issueKey: string;
  /** Where it sits and how quiet it is. */
  className?: string;
}) {
  const { t } = useT();
  const { said, copy } = useCopy();
  return (
    <button
      type="button"
      onClick={() => void copy(issueKey)}
      title={t('copy.key', { key: issueKey })}
      className={`${className} rounded px-1 font-mono transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft`}
    >
      <span aria-live="polite">
        {said === 'copied' ? t('copy.copied') : said === 'failed' ? t('copy.failed') : issueKey}
      </span>
    </button>
  );
}
