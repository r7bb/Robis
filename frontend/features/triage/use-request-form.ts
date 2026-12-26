'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type RequestFormState = ResponseOf<(typeof contracts)['requestForms.get']>['form'];

const formKey = (workspaceId: string, projectId: string) => [
  'request-form',
  workspaceId,
  projectId,
];

/** A board's request form, for its admins: null before it was first turned on. */
export function useRequestForm(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: formKey(workspaceId, projectId),
    queryFn: () => call(contracts['requestForms.get'], { params: { workspaceId, projectId } }),
  });
}

type Change =
  | { kind: 'enable' }
  | { kind: 'disable' }
  | { kind: 'rotate' }
  | { kind: 'words'; title: string; intro: string };

/** One change to the form; the answer is the form as it now stands. */
export function useRequestFormChange(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  const params = { workspaceId, projectId };
  return useMutation({
    mutationFn: (change: Change) => {
      switch (change.kind) {
        case 'enable':
          return call(contracts['requestForms.enable'], { params, body: {} });
        case 'disable':
          return call(contracts['requestForms.disable'], { params, body: {} });
        case 'rotate':
          return call(contracts['requestForms.rotate'], { params, body: {} });
        case 'words':
          return call(contracts['requestForms.update'], {
            params,
            body: { title: change.title, intro: change.intro },
          });
      }
    },
    onSuccess: (answer) => queryClient.setQueryData(formKey(workspaceId, projectId), answer),
  });
}
