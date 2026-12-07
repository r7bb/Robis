'use client';

import { useEffect, useState } from 'react';
import { branchName } from './branch-name.ts';

/** How long "Copied" stays on the button. */
const SAID_MS = 2000;

/**
 * Copy a git branch name for the issue, its key first, so a pull request
 * from that branch links itself here. For a laptop, where the code is; a
 * phone has no terminal to paste it into.
 */
export function CopyBranch({ issueKey, title }: { issueKey: string; title: string }) {
  const [said, setSaid] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => setSaid(null), SAID_MS);
    return () => window.clearTimeout(timer);
  }, [said]);

  const name = branchName(issueKey, title);
  async function copy() {
    try {
      await navigator.clipboard.writeText(name);
      setSaid('copied');
    } catch {
      // No clipboard here (an insecure page, or permission refused): the button says so.
      setSaid('failed');
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={name}
      className="hidden rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:inline-block"
    >
      <span aria-live="polite">
        {said === 'copied' ? 'Branch copied' : said === 'failed' ? 'Could not copy' : 'Copy branch'}
      </span>
    </button>
  );
}
