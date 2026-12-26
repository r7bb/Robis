'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { call } from '../../lib/api.ts';
import { documentHref } from '../../lib/links.ts';

export type DocTemplate = ResponseOf<
  (typeof contracts)['documentTemplates.list']
>['templates'][number];

export const docTemplatesKey = (workspaceId: string) =>
  ['document-templates', workspaceId] as const;

/** The workspace's document templates, by name. */
export function useDocTemplates(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: docTemplatesKey(workspaceId),
    queryFn: () => call(contracts['documentTemplates.list'], { params: { workspaceId } }),
    enabled,
    staleTime: 60_000,
  });
}

/** Start a text document from a template, then open it. */
export function useStartFromTemplate(workspaceId: string) {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: ({
      templateId,
      title,
      draft,
    }: {
      templateId: string;
      title?: string;
      /** "Only me": a draft, the writer's alone until published. */
      draft?: boolean;
    }) =>
      call(contracts['documentTemplates.start'], {
        params: { workspaceId, templateId },
        body: { ...(title ? { title } : {}), ...(draft ? { draft } : {}) },
      }),
    onSuccess: async ({ document }) => {
      await queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] });
      router.push(documentHref(workspaceId, document.id));
    },
  });
}
