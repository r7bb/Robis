'use client';

import { useEffect, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { afterShareFailed, shareWay } from '../../lib/share-way.ts';
import { issueLink } from './share-link.ts';
import { useOnIssueKey } from './use-issue-keys.ts';

/** How long "Copied" stays on the button. */
const SAID_MS = 2000;

type Said = 'copied' | 'failed' | null;

/** Copy the issue's link, saying how it went; never throws. */
export async function copyIssueLink(workspaceId: string, issueId: string): Promise<Said> {
  try {
    await navigator.clipboard.writeText(issueLink(window.location.origin, workspaceId, issueId));
    return 'copied';
  } catch {
    // No clipboard here (an insecure page, or permission refused): the button says so.
    return 'failed';
  }
}

function device() {
  return {
    canShare: typeof navigator.share === 'function',
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
  };
}

/**
 * Share an issue: on a phone, the phone's own share sheet (messages, mail,
 * whatever is installed); elsewhere, its link copied, with Copied said on
 * the button and to a screen reader.
 */
export function ShareIssue({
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
  const [said, setSaid] = useState<Said>(null);
  const [way, setWay] = useState<'share' | 'copy'>('copy');
  // Read after the first paint: the server cannot know the device.
  useEffect(() => setWay(shareWay(device())), []);
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => setSaid(null), SAID_MS);
    return () => window.clearTimeout(timer);
  }, [said]);

  // Y copies the link from anywhere on the page, a phone's share sheet aside.
  useOnIssueKey('copy-link', () => {
    void copyIssueLink(workspaceId, issueId).then(setSaid);
  });

  async function share() {
    if (way === 'share') {
      try {
        await navigator.share({
          title: `${issueKey} ${title}`,
          url: issueLink(window.location.origin, workspaceId, issueId),
        });
        return;
      } catch (error) {
        // Put away by the person: nothing to say. Anything else falls back to copying.
        if (afterShareFailed(error) === 'quiet') return;
      }
    }
    setSaid(await copyIssueLink(workspaceId, issueId));
  }

  const label = said === 'copied' ? t('copy.copied') : said === 'failed' ? t('copy.failed') : null;
  return (
    <button
      type="button"
      onClick={() => void share()}
      className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">
        {label ?? (way === 'share' ? t('copy.share') : t('copy.link'))}
      </span>
    </button>
  );
}
