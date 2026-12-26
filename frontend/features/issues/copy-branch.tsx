'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';
import { branchName } from './branch-name.ts';
import { useOnIssueKey } from './use-issue-keys.ts';

/**
 * Copy a git branch name for the issue, its key first, so a pull request
 * from that branch links itself here. For a laptop, where the code is; a
 * phone has no terminal to paste it into.
 */
export function CopyBranch({ issueKey, title }: { issueKey: string; title: string }) {
  const { t } = useT();
  const { said, copy } = useCopy();
  const name = branchName(issueKey, title);
  useOnIssueKey('copy-branch', () => void copy(name));
  return (
    <button
      type="button"
      onClick={() => void copy(name)}
      title={`${name} (Shift-Y)`}
      className="hidden rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:inline-block"
    >
      <span aria-live="polite">
        {said === 'copied'
          ? t('copy.branchCopied')
          : said === 'failed'
            ? t('copy.failed')
            : t('copy.branch')}
      </span>
    </button>
  );
}
