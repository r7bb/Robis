'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from './api.ts';
import { remembered } from './remembered.ts';

/** The workspace's members, as a list and by id, for names and faces. */
export function usePeople(workspaceId: string) {
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const list = members.data?.members;
  const people = useMemo(
    () => new Map((list ?? []).map((member) => [member.userId, member])),
    [list],
  );
  return { list: list ?? [], people };
}

/** The signed-in person's id, or null while it loads. */
export function useMyId(): string | null {
  const me = useQuery({
    queryKey: ['me'],
    // Through `remembered`, as the issue page reads it: whoever is signed in
    // claims this device, so what is kept on it (drafts, recent searches)
    // is theirs and survives a reload, however they signed in.
    queryFn: remembered('me', () => call(contracts['auth.me'])),
    retry: false,
  });
  return me.data?.user.id ?? null;
}
