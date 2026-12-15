'use client';

import { contracts } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { PresenceBar } from '../../../../../components/presence.tsx';
import { CopyKey } from '../../../../../features/issues/copy-key.tsx';
import { IssueDetail } from '../../../../../features/issues/issue-detail.tsx';
import { ISSUE_PAGE_SHORTCUTS } from '../../../../../features/issues/issue-page-keys.ts';
import { useIssueKeys } from '../../../../../features/issues/use-issue-keys.ts';
import { WorkspaceShortcuts } from '../../../../../features/workspace/workspace-shortcuts.tsx';
import { call } from '../../../../../lib/api.ts';
import { usePageTitle } from '../../../../../lib/page-title.ts';
import { useCoalesced, useRealtime } from '../../../../../lib/realtime.ts';
import { concernsIssue } from '../../../../../lib/realtime-events.ts';
import { remembered } from '../../../../../lib/remembered.ts';
import { lastTheme, useApplyTheme } from '../../../../../lib/theme.ts';

/** A step back in the trail above the issue. */
const CRUMB =
  'rounded transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * One issue as a page of its own, with a way back to its workspace and
 * board. The same issue opens over the board as a peek (see `IssuePeek`).
 */
export default function IssuePage() {
  const { workspaceId, issueId } = useParams<{ workspaceId: string; issueId: string }>();
  const router = useRouter();
  // S stars, W watches, Y copies the link, Shift-Y the branch.
  useIssueKeys();
  const queryClient = useQueryClient();

  // Refresh when something happens to this issue (an edit, a comment, an
  // image), so a field someone else changed does not sit stale on screen;
  // other events in the workspace leave it alone, and a burst is one refresh.
  const refreshIssue = useCoalesced(() => {
    queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
    queryClient.invalidateQueries({ queryKey: ['comments', workspaceId, issueId] });
  });
  const { presence, state: realtimeState } = useRealtime(
    workspaceId,
    issueId,
    (event) => {
      if (concernsIssue(event, issueId)) refreshIssue();
    },
    // Only this issue's events reach the socket at all (stage 3, item 24).
    { scopes: [{ kind: 'issue', issueId }] },
  );

  // Read first, so this device is claimed for whoever is signed in and the
  // page's answers can be kept for them to open offline (C8).
  useQuery({
    queryKey: ['me'],
    queryFn: remembered('me', () => call(contracts['auth.me'])),
    retry: false,
  });
  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: remembered(`workspace:${workspaceId}`, () =>
      call(contracts['workspaces.get'], { params: { workspaceId } }),
    ),
  });
  useApplyTheme(workspace.data?.workspace.theme ?? lastTheme());
  const issue = useQuery({
    queryKey: ['issue', workspaceId, issueId],
    queryFn: remembered(`issue:${issueId}`, () =>
      call(contracts['issues.get'], { params: { workspaceId, issueId } }),
    ),
  });
  const data = issue.data?.issue;
  usePageTitle(data ? `${data.key} ${data.title}` : null);

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
      {/* ? lists this page's keys first, then those that work everywhere. */}
      <WorkspaceShortcuts
        role={workspace.data?.workspace.role}
        page={{ title: 'On this issue', shortcuts: ISSUE_PAGE_SHORTCUTS }}
      />
      <nav className="flex min-w-0 flex-wrap items-center text-sm text-faint">
        <Link href="/workspaces" className={CRUMB}>
          Workspaces
        </Link>
        <span aria-hidden="true" className="mx-2 text-line">
          /
        </span>
        <Link href={`/workspaces/${workspaceId}`} className={CRUMB}>
          {workspace.data?.workspace.name ?? '…'}
        </Link>
        {data && (
          <>
            <span aria-hidden="true" className="mx-2 text-line">
              /
            </span>
            <Link href={`/workspaces/${workspaceId}/projects/${data.projectId}`} className={CRUMB}>
              Board
            </Link>
          </>
        )}
        <span aria-hidden="true" className="mx-2 text-line">
          /
        </span>
        {data ? (
          <CopyKey issueKey={data.key} className="-mx-1 text-muted" />
        ) : (
          <span className="font-mono text-muted">…</span>
        )}
      </nav>

      <div className="mt-4">
        <IssueDetail
          workspaceId={workspaceId}
          issueId={issueId}
          toolbar={<PresenceBar users={presence} state={realtimeState} here={issueId} />}
          onDeleted={(projectId) =>
            router.replace(
              projectId
                ? `/workspaces/${workspaceId}/projects/${projectId}`
                : `/workspaces/${workspaceId}`,
            )
          }
        />
      </div>
    </main>
  );
}
