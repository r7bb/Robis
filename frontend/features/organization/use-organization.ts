'use client';

import { contracts, type OrganizationTemplate, seatsAvailable } from '@robis/shared';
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

/** Whether this workspace offers seats and all that hangs on them: organization mode (O8). */
export function useSeatsOffered(workspaceId: string): boolean {
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  return seatsAvailable({ organizationMode: workspace.data?.workspace.organizationMode ?? false });
}
