'use client';

import { contracts } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import { PresenceBar } from '../../../../../../components/presence.tsx';
import { CopyKey } from '../../../../../../features/issues/copy-key.tsx';
import { IssueDetail } from '../../../../../../features/issues/issue-detail.tsx';
import { useIssueKeys } from '../../../../../../features/issues/use-issue-keys.ts';
import { useLive, useLiveEvents } from '../../../../../../features/workspace/live.tsx';
import { call } from '../../../../../../lib/api.ts';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import {
  afterLeaving,
  canMorph,
  cardParts,
  morphIssue,
  partsOf,
  plainClick,
} from '../../../../../../lib/issue-morph.ts';
import { boardHref } from '../../../../../../lib/links.ts';
import { meQuery } from '../../../../../../lib/me-query.ts';
import { usePageTitle } from '../../../../../../lib/page-title.ts';
import { useCoalesced } from '../../../../../../lib/realtime.ts';
import { concernsIssue } from '../../../../../../lib/realtime-events.ts';
import { remembered } from '../../../../../../lib/remembered.ts';

/** A step back in the trail above the issue. */
const CRUMB =
  'min-w-0 truncate rounded transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * One issue as a page of its own, inside the workspace's frame (its search,
 * boards and inbox), with a way back to its board. The same issue opens
 * over the board as a peek (see `IssuePeek`). The frame lists this page's
 * keys under ? (see `pageShortcutsFor`) and hears this issue on its one
 * live connection.
 */
export default function IssuePage() {
  const { workspaceId, issueId } = useParams<{ workspaceId: string; issueId: string }>();
  const router = useRouter();
  // S stars, W watches, Y copies the link, Shift-Y the branch.
  useIssueKeys();
  const queryClient = useQueryClient();
  const { presence, state: realtimeState } = useLive();

  // Refresh when something happens to this issue (an edit, a comment, an
  // image), so a field someone else changed does not sit stale on screen;
  // other events in the workspace leave it alone, and a burst is one refresh.
  const refreshIssue = useCoalesced(() => {
    queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
    queryClient.invalidateQueries({ queryKey: ['comments', workspaceId, issueId] });
  });
  useLiveEvents((event) => {
    if (concernsIssue(event, issueId)) refreshIssue();
  });

  // Read first, so this device is claimed for whoever is signed in and the
  // page's answers can be kept for them to open offline (C8).
  const me = useQuery({
    ...meQuery(),
    retry: false,
  });
  const issue = useQuery({
    queryKey: ['issue', workspaceId, issueId],
    queryFn: remembered(`issue:${issueId}`, () =>
      call(contracts['issues.get'], { params: { workspaceId, issueId } }),
    ),
  });
  const data = issue.data?.issue;
  usePageTitle(data ? `${data.key} ${data.title}` : null);

  return (
    // What the peek grows into, and what goes back into the card (issue-morph.ts).
    <div data-issue-page className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">
      <IssueDetail
        workspaceId={workspaceId}
        issueId={issueId}
        lead={
          <IssueTrail
            workspaceId={workspaceId}
            issueId={issueId}
            projectId={data?.projectId}
            issueKey={data?.key}
          />
        }
        toolbar={
          // You are left out of the faces: alone here, it says Just you.
          <PresenceBar
            users={presence}
            state={realtimeState}
            here={issueId}
            excludeUserId={me.data?.user.id}
          />
        }
        onDeleted={(projectId) =>
          router.replace(
            projectId ? boardHref(workspaceId, projectId) : `/workspaces/${workspaceId}`,
          )
        }
      />
    </div>
  );
}

/**
 * The board the issue is on, then its key (pressed, it copies itself). Back
 * to the board, the page shrinks into the issue's card there.
 */
function IssueTrail({
  workspaceId,
  issueId,
  projectId,
  issueKey,
}: {
  workspaceId: string;
  issueId: string;
  projectId: string | undefined;
  issueKey: string | undefined;
}) {
  const router = useRouter();
  const { t } = useT();
  // The sidebar asks for the same list, so this is usually answered already.
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    enabled: projectId !== undefined,
  });
  const boardName = projects.data?.projects.find((project) => project.id === projectId)?.name;
  return (
    <nav aria-label={t('issue.where')} className="flex min-w-0 items-center text-sm text-faint">
      {projectId ? (
        <>
          <Link
            href={boardHref(workspaceId, projectId)}
            onClick={(event) =>
              backIntoCard(event, issueId, () => router.push(boardHref(workspaceId, projectId)))
            }
            className={CRUMB}
          >
            {boardName ?? t('issue.board')}
          </Link>
          <span aria-hidden="true" className="mx-2 shrink-0 text-line">
            /
          </span>
        </>
      ) : null}
      {issueKey ? (
        <CopyKey issueKey={issueKey} className="-mx-1 shrink-0 text-muted" />
      ) : (
        <span className="font-mono text-muted">…</span>
      )}
    </nav>
  );
}

/**
 * A plain click back to the board: the page shrinks into the issue's card
 * once the board has drawn it. With a modifier held, or nothing to morph,
 * the link opens as links do.
 */
function backIntoCard(event: MouseEvent, issueId: string, go: () => void) {
  if (!plainClick(event) || !canMorph()) return;
  event.preventDefault();
  morphIssue({
    issueId,
    way: 'close',
    from: partsOf(document.querySelector<HTMLElement>('[data-issue-page]')),
    change: go,
    arrive: afterLeaving('[data-issue-page]', () => cardParts(issueId)),
  });
}
