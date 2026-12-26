'use client';

import type { Avatar, UserStatus } from '@robis/shared';
import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useMemo } from 'react';
import { call } from './api.ts';
import type { PersonFacts } from './person-title.ts';

const NO_AVATARS: ReadonlyMap<string, Avatar> = new Map();

/** The current workspace's member list, shared by everything that reads it. */
function useMembersHere() {
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  return useQuery({
    queryKey: ['members', workspaceId],
    // Only runs once there is a workspace on the route (`enabled` below).
    queryFn: () =>
      call(contracts['members.list'], { params: { workspaceId: workspaceId as string } }),
    enabled: Boolean(workspaceId),
  });
}

/**
 * Every member's picture in the current workspace, by user id.
 *
 * Shares the `['members', workspaceId]` cache with the roster and the Team
 * tab, so a board card, a comment or a presence chip costs no extra request.
 * Outside a workspace route it is simply empty and everyone shows initials.
 */
export function useMemberAvatars(): ReadonlyMap<string, Avatar> {
  const members = useMembersHere();
  // One Map per fetched member list, not per render, so consumers that
  // memoise on it are not invalidated by every keystroke or presence ping.
  return useMemo(
    () =>
      members.data
        ? new Map(members.data.members.map((member) => [member.userId, member.avatar]))
        : NO_AVATARS,
    [members.data],
  );
}

const NO_NAMES: ReadonlyMap<string, string> = new Map();

/** Every member's name in the current workspace, by user id: a person field on a card. */
export function useMemberNames(): ReadonlyMap<string, string> {
  const members = useMembersHere();
  return useMemo(
    () =>
      members.data
        ? new Map(members.data.members.map((member) => [member.userId, member.name]))
        : NO_NAMES,
    [members.data],
  );
}

/**
 * Every member's days away in the current workspace, by user id; only those
 * with some. Members only: the list leaves them out for a guest.
 */
export function useMemberTimeOff(): ReadonlyMap<string, readonly string[]> {
  const members = useMembersHere();
  return useMemo(
    () =>
      new Map(
        (members.data?.members ?? []).flatMap((member) =>
          member.timeOff?.length ? [[member.userId, member.timeOff] as const] : [],
        ),
      ),
    [members.data],
  );
}

/** Every member's status in the current workspace, by user id; only those with one. */
export function useMemberStatuses(): ReadonlyMap<string, UserStatus> {
  const members = useMembersHere();
  return useMemo(
    () =>
      new Map(
        (members.data?.members ?? []).flatMap((member) =>
          member.status ? [[member.userId, member.status] as const] : [],
        ),
      ),
    [members.data],
  );
}

/**
 * What each member's name can say when pointed at: what they do here, their
 * bio and the time zone they share (for their local time), by user id.
 */
export function useMemberFacts(): ReadonlyMap<string, PersonFacts> {
  const members = useMembersHere();
  return useMemo(
    () =>
      new Map(
        (members.data?.members ?? []).map(
          (member) =>
            [
              member.userId,
              {
                title: member.title,
                bio: member.bio,
                pronouns: member.pronouns,
                zone: member.localTimeZone,
              },
            ] as const,
        ),
      ),
    [members.data],
  );
}
