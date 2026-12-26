'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { triageHref } from '../../lib/links.ts';

/**
 * The board's way to its triage inbox, with how many wait there. Shown when
 * triage is on, or to someone who may turn it on, so nobody else sees a link
 * to a switched-off feature.
 */
export function TriageLink({
  workspaceId,
  projectId,
  project,
  canSwitch,
  canRead,
}: {
  workspaceId: string;
  projectId: string;
  /** As the workspace's list has it; undefined while that loads. */
  project: { triageEnabled: boolean; triagePending: number } | undefined;
  canSwitch: boolean;
  /** Members read the inbox; a guest only suggests into it. */
  canRead: boolean;
}) {
  const { t } = useT();
  if (!canRead) return null;
  const pending = project?.triagePending ?? 0;
  if (!project?.triageEnabled && !canSwitch && pending === 0) return null;
  return (
    <Link
      href={triageHref(workspaceId, projectId)}
      className="flex items-center gap-1.5 min-h-6 rounded px-1.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      {t('triage.title')}
      {pending > 0 ? (
        <span className="rounded-full bg-accent/15 px-1.5 font-medium tabular-nums text-accent-soft">
          {pending}
          <span className="sr-only"> {t('triage.linkWaiting')}</span>
        </span>
      ) : null}
    </Link>
  );
}

/** Open the board's Triage page, where it has triage on; nothing to offer otherwise. */
export function useTriageOpener(
  workspaceId: string,
  projectId: string,
  project: { triageEnabled: boolean } | undefined,
): (() => void) | undefined {
  const router = useRouter();
  if (!project?.triageEnabled) return undefined;
  return () => router.push(triageHref(workspaceId, projectId));
}
