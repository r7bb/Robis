'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { boardAt, boardsToSwitch } from '../../lib/board-switch.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { useHoldMenu } from './use-hold-menu.tsx';

/**
 * The phone's Boards tab, held: a menu of the workspace's open boards
 * above it, the one showing marked, so moving between boards is a hold
 * and a tap. The tab itself still opens the board you were last on.
 */
export function useBoardsHold(workspaceId: string) {
  const router = useRouter();
  const { t } = useT();
  const pathname = usePathname();
  // Asked for once a finger lands on the tab, so the list is there by the time the hold takes.
  const [wanted, setWanted] = useState(false);
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    enabled: wanted,
  });

  const actions = boardsToSwitch(projects.data?.projects ?? [], boardAt(pathname, workspaceId)).map(
    (board) => ({
      label: board.name,
      group: t('nav.boards'),
      pressed: board.current,
      run: () => router.push(boardHref(workspaceId, board.id)),
    }),
  );
  return useHoldMenu(actions, t('hold.board'), () => setWanted(true));
}
