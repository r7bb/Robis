'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { FilterChoice, FilterTarget } from './filter-suggest-model.ts';

export type FilterChoices = Record<FilterTarget, FilterChoice[]> & {
  /** Whether the lists have come, so a name missing from them is known to be no one. */
  loaded: boolean;
};

/**
 * What the search filters can name: the workspace's people (you first, as
 * `me`), its rooms, and the boards you may read (the server leaves out a
 * private board you are not on). The same queries the workspace frame and
 * chat already keep, so nothing more is fetched.
 */
export function useFilterChoices(workspaceId: string): FilterChoices {
  const { t } = useT();
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const rooms = useQuery({
    queryKey: ['channels', workspaceId],
    queryFn: () => call(contracts['channels.list'], { params: { workspaceId } }),
  });
  const boards = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const me = t('searchFilters.me');
  return useMemo(
    () => ({
      person: [
        { id: 'me', value: 'me', label: me },
        ...(members.data?.members ?? []).map((member) => ({
          id: member.userId,
          value: member.username,
          label: member.name,
          detail: `@${member.username}`,
        })),
      ],
      room: (rooms.data?.channels ?? []).map((room) => ({
        id: room.id,
        value: room.name,
        label: `#${room.name}`,
      })),
      // Archived boards too: the server still narrows to one.
      board: (boards.data?.projects ?? []).map((board) => ({
        id: board.id,
        value: board.key,
        label: board.name,
        detail: board.key,
      })),
      loaded: Boolean(members.data && rooms.data && boards.data),
    }),
    [me, members.data, rooms.data, boards.data],
  );
}
