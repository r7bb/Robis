'use client';

import { can, contracts, type Role } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { DeleteButton } from '../../components/delete-button.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Delete the board on show, for those who may: last under the More of the
 * board's actions, set apart there as a thing that takes something away.
 * Afterwards the workspace opens on another board, or says there are none.
 */
export function DeleteBoard({
  workspaceId,
  projectId,
  name,
  role,
}: {
  workspaceId: string;
  projectId: string;
  name: string;
  role: Role | undefined;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { t } = useT();
  const remove = useMutation({
    mutationFn: () => call(contracts['projects.delete'], { params: { workspaceId, projectId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      router.replace(`/workspaces/${workspaceId}`);
    },
  });

  return (
    <DeleteButton
      allowed={role !== undefined && can(role, 'project:delete')}
      kind="board"
      name={name}
      menuLabel={t('board.deleteBoard')}
      cascade={t('board.deleteCascade')}
      onConfirm={() => remove.mutateAsync()}
    />
  );
}
