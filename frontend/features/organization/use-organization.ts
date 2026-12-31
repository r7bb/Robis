'use client';

import {
  contracts,
  noticeDaysInEffect,
  type OrganizationTemplate,
  seatsAvailable,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';

/**
 * An admin turning organization mode on or off (O8), or starting from a
 * template; then the workspace, its seats, dates, shifts, meetings and the rail
 * read again, so what it turns on shows or goes at once.
 */
export function useSetOrganization(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (asked: { on: boolean; template?: OrganizationTemplate }) =>
      call(contracts['organization.set'], { params: { workspaceId }, body: asked }),
    onSuccess: async () => {
      await Promise.all(
        [
          ['workspace', workspaceId],
          ['seats', workspaceId],
          ['org-dates', workspaceId],
          ['calendar-week', workspaceId],
          ['my-org-dates'],
          ['my-signup-shifts'],
          ['documents', workspaceId],
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
  });
}

/**
 * An owner or admin allowing proxies at meetings, or no longer; then the
 * workspace and every meeting's motions read again, so it shows at once.
 */
export function useSetProxies(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (allow: boolean) =>
      call(contracts['organization.proxies'], { params: { workspaceId }, body: { allow } }),
    onSuccess: async () => {
      await Promise.all(
        [
          ['workspace', workspaceId],
          ['motions', workspaceId],
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
  });
}

/**
 * An owner or admin setting the days of notice a meeting asks for, or
 * none; then the workspace and its meetings (and their packs) read again,
 * so short notice shows or goes at once.
 */
export function useSetMeetingNotice(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (days: number | null) =>
      call(contracts['organization.meetingNotice'], { params: { workspaceId }, body: { days } }),
    onSuccess: async () => {
      await Promise.all(
        [
          ['workspace', workspaceId],
          ['meetings', workspaceId],
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
  });
}

/** The days of notice a meeting asks for here: null outside organization mode or with none set. */
export function useMeetingNoticeDays(workspaceId: string): number | null {
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const loaded = workspace.data?.workspace;
  return loaded ? noticeDaysInEffect(loaded) : null;
}

/** Whether this workspace offers seats and all that hangs on them: organization mode (O8). */
export function useSeatsOffered(workspaceId: string): boolean {
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  return seatsAvailable({ organizationMode: workspace.data?.workspace.organizationMode ?? false });
}
