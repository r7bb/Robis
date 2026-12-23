import { contracts } from '@robis/shared';
import { queryOptions } from '@tanstack/react-query';
import { call } from './api.ts';
import { remembered } from './remembered.ts';

/**
 * The one way to ask for a workspace (its name, your role, its settings).
 *
 * Every screen shares the `['workspace', id]` query, and React Query runs
 * whichever `queryFn` mounted first. When some copies kept the answer on
 * the device and others did not, the plain one could win: offline, the
 * issue page inside the board frame then had no role, so it hid the comment
 * box (the offline-issue journey). So there is one definition, kept on the
 * device, and every caller spreads it.
 */
export function workspaceQuery(workspaceId: string) {
  return queryOptions({
    queryKey: ['workspace', workspaceId] as const,
    queryFn: remembered(`workspace:${workspaceId}`, () =>
      call(contracts['workspaces.get'], { params: { workspaceId } }),
    ),
  });
}
