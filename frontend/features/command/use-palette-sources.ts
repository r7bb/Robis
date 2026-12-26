'use client';

import { contracts } from '@robis/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import { joinableMeeting } from '../../lib/next-meeting.ts';
import { recentIssues } from '../../lib/recent-issues.ts';
import { useDebounced } from '../../lib/use-debounced.ts';
import { useMinute } from '../../lib/use-minute.ts';
import { type WorkspaceSources, workspaceCommands } from '../../lib/workspace-commands.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { openCapture } from '../capture/capture.ts';
import { useChannels } from '../chat/use-chat.ts';
import { useTodayMeetings } from '../home/use-today-meetings.ts';
import { openShortcuts } from '../workspace/workspace-shortcuts.tsx';

/** Wait this long after typing stops before searching, as the search box does: searches are rate limited. */
const SEARCH_DEBOUNCE_MS = 200;
/** Enough of each kind once comments are left out. */
const SEARCH_LIMIT = 15;

/**
 * What the palette lists besides a page's own commands (C2). Boards,
 * channels and people come from the same cached queries as the rest of the
 * workspace, so opening the palette rarely costs a request; issues and
 * documents are searched for once typing pauses.
 */
export function usePaletteSources(
  workspaceId: string,
  query: string,
  pageFilesIssues: boolean,
  /** A board lists its own shortcuts, these among them: then the palette offers only its. */
  pageListsShortcuts = false,
): ReturnType<typeof workspaceCommands> & { searching: boolean } {
  const router = useRouter();
  const { locale } = useT();
  const { projectId } = useParams<{ projectId?: string }>();
  const typed = useDebounced(query.trim(), SEARCH_DEBOUNCE_MS);
  // Read once each time the palette opens (it is drawn only while open), not per key.
  const [recent] = useState(() => recentIssues(workspaceId));

  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const channels = useChannels(workspaceId);
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  // Shared with the rest of the app, so this is rarely a request.
  const me = useQuery({
    ...meQuery(),
    retry: false,
  });
  // Shared with the sidebar's Direct messages link, so it is fetched once.
  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });
  const search = useQuery({
    queryKey: ['palette-search', workspaceId, typed],
    queryFn: () =>
      call(contracts['search.workspace'], {
        params: { workspaceId },
        query: { q: typed, limit: SEARCH_LIMIT },
      }),
    enabled: typed.length > 0,
    staleTime: 30_000,
    // The last results stay up while the next arrive, so the list does not flash.
    placeholderData: keepPreviousData,
  });

  // The same day's meetings as the top bar's Next up, so rarely a request.
  const now = useMinute();
  const today = useTodayMeetings(now);
  const joinable = now && today.data ? joinableMeeting(today.data.meetings, now, locale) : null;

  const sources: WorkspaceSources = {
    workspaceId,
    projects: projects.data?.projects ?? [],
    channels: channels.data?.channels ?? [],
    people: members.data?.members ?? [],
    // Results for an older query are never shown, or chosen, under a newer one.
    hits:
      search.data && search.data.query === typed && typed === query.trim()
        ? search.data.results
        : [],
    query,
    currentProjectId: projectId ?? null,
    pageFilesIssues,
    meId: me.data?.user.id ?? null,
    sandbox: Boolean(me.data?.user.sandboxUntil),
    directMessages: workspace.data?.workspace.directMessagesEnabled ?? false,
    go: (href) => router.push(href),
    locale,
    capture: openCapture,
    ...(pageListsShortcuts ? {} : { help: openShortcuts }),
    recent,
    join: joinable
      ? {
          title: joinable.meeting.title,
          when: joinable.when,
          run: () => window.open(joinable.meeting.joinUrl, '_blank', 'noopener,noreferrer'),
        }
      : null,
  };
  return {
    ...workspaceCommands(sources),
    searching: typed !== query.trim() || (typed.length > 0 && search.isFetching),
  };
}
