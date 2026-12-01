'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

const triageKey = (workspaceId: string, projectId: string) => ['triage', workspaceId, projectId];

/** A project's inbox: the undecided issues on show, or the snoozed ones. */
export function useTriage(workspaceId: string, projectId: string, snoozed: boolean) {
  return useQuery({
    queryKey: [...triageKey(workspaceId, projectId), snoozed ? 'snoozed' : 'waiting'],
    queryFn: () =>
      call(contracts['triage.list'], {
        params: { workspaceId, projectId },
        query: snoozed ? { snoozed: 'yes' } : {},
      }),
  });
}

/** After any decision: the inbox, the board and every count that moved. */
function useSettled(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: triageKey(workspaceId, projectId) }),
      queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] }),
      // A copy marked may be of an issue on any board: every board's count.
      queryClient.invalidateQueries({ queryKey: ['project-asked-for', workspaceId] }),
    ]);
}

export type Decision =
  | { kind: 'accept'; priority?: string; assigneeId?: string | null }
  | { kind: 'decline'; reason: string }
  | { kind: 'duplicate'; duplicateOfId: string }
  | { kind: 'snooze'; until: Date };

/** One decision on one issue; the page says what happened from the answer. */
export function useDecide(workspaceId: string, projectId: string) {
  const settled = useSettled(workspaceId, projectId);
  return useMutation({
    mutationFn: async ({
      issueId,
      decision,
    }: {
      issueId: string;
      decision: Decision;
    }): Promise<unknown> => {
      const params = { workspaceId, issueId };
      switch (decision.kind) {
        case 'accept':
          return call(contracts['triage.accept'], {
            params,
            body: {
              ...(decision.priority ? { priority: decision.priority as never } : {}),
              ...(decision.assigneeId ? { assigneeId: decision.assigneeId } : {}),
            },
          });
        case 'decline':
          return call(contracts['triage.decline'], { params, body: { reason: decision.reason } });
        case 'duplicate':
          return call(contracts['triage.duplicate'], {
            params,
            body: { duplicateOfId: decision.duplicateOfId },
          });
        case 'snooze':
          return call(contracts['triage.snooze'], {
            params,
            body: { until: decision.until.toISOString() },
          });
      }
    },
    onSettled: settled,
  });
}

/** Show a snoozed issue again now. */
export function useWake(workspaceId: string, projectId: string) {
  const settled = useSettled(workspaceId, projectId);
  return useMutation({
    mutationFn: (issueId: string) =>
      call(contracts['triage.unsnooze'], { params: { workspaceId, issueId } }),
    onSettled: settled,
  });
}

/** Turn the project's inbox on or off. */
export function useTriageSwitch(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { triageEnabled: enabled },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
  });
}

/** The project as the workspace's list has it: its name, and whether triage is on. */
export function useTriageProject(workspaceId: string, projectId: string) {
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  return {
    loaded: projects.isSuccess,
    project: projects.data?.projects.find((project) => project.id === projectId) ?? null,
  };
}
