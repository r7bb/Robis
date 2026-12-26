import { contracts } from '@robis/shared';
import { call } from '../../lib/api.ts';

/** The workspace's documents, flat: one cache the rail and every document page share. */
export function documentsQuery(workspaceId: string) {
  return {
    queryKey: ['documents', workspaceId],
    queryFn: () => call(contracts['documents.list'], { params: { workspaceId } }),
  };
}
