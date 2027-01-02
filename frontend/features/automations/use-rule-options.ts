'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useChannels } from '../chat/use-chat.ts';
import { useTemplates } from '../templates/use-templates.ts';

/**
 * What the rule editor offers to choose from: people (passed in by the rules
 * page), boards, rooms, issue templates and label names (null while they
 * load). Each loads once and is shared
 * with the rest of the app through its usual key.
 */

type Option = { id: string; name: string };

export type RuleOptions = {
  members: { userId: string; name: string }[];
  boards: Option[];
  rooms: Option[];
  templates: Option[];
  labels: string[] | null;
};

export function useRuleOptions(workspaceId: string, members: RuleOptions['members']): RuleOptions {
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const channels = useChannels(workspaceId);
  const templates = useTemplates(workspaceId);
  const labels = useLabelNames(workspaceId);
  return {
    members,
    boards: (projects.data?.projects ?? [])
      .filter((project) => !project.archived)
      .map((project) => ({ id: project.id, name: project.name })),
    rooms: (channels.data?.channels ?? []).map((channel) => ({
      id: channel.id,
      name: channel.name,
    })),
    templates: (templates.data?.templates ?? []).map((template) => ({
      id: template.id,
      name: template.name,
    })),
    labels,
  };
}

/** The workspace's label names, null while they load; shared with the rest of the app's label list. */
export function useLabelNames(workspaceId: string): string[] | null {
  const labels = useQuery({
    queryKey: ['labels', workspaceId],
    queryFn: () => call(contracts['labels.list'], { params: { workspaceId } }),
  });
  return labels.data ? labels.data.labels.map((label) => label.name) : null;
}
