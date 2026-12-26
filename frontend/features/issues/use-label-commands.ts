'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueLabelCommands } from '../../lib/page-commands.ts';
import { useCommands } from '../command/command-provider.tsx';

/**
 * The open issue's labels in the palette: Add label Bug, Remove label
 * Design, set as the picker sets them. The palette hides them from anyone
 * who may not edit the issue, as the page hides the picker's button.
 */
export function useIssueLabelCommands(
  workspaceId: string,
  issueId: string,
  issue: { key: string; labelIds: readonly string[] } | undefined,
) {
  const queryClient = useQueryClient();
  const { locale } = useT();
  const labels = useQuery({
    queryKey: ['labels', workspaceId],
    queryFn: () => call(contracts['labels.list'], { params: { workspaceId } }),
  });
  const set = useMutation({
    mutationFn: (labelIds: string[]) =>
      call(contracts['issues.setLabels'], { params: { workspaceId, issueId }, body: { labelIds } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
      queryClient.invalidateQueries({ queryKey: ['labels', workspaceId] });
    },
  });
  useCommands(
    issue
      ? issueLabelCommands({
          issueKey: issue.key,
          labels: labels.data?.labels ?? [],
          current: issue.labelIds,
          setLabels: (labelIds) => set.mutate(labelIds),
          locale,
        })
      : [],
  );
}
