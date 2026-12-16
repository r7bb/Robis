'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { call } from '../../lib/api.ts';
import { boardAt, boardsToSwitch } from '../../lib/board-switch.ts';
import { boardHref } from '../../lib/links.ts';
import { useTabHold } from './use-tab-hold.ts';

/**
 * The phone's Boards tab, held: a menu of the workspace's open boards
 * above it, the one showing marked, so moving between boards is a hold
 * and a tap. The tab itself still opens the board you were last on.
 */
export function useBoardsHold(workspaceId: string) {
  const router = useRouter();
  const pathname = usePathname();
  const opener = useRef<HTMLAnchorElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  // Asked for once a finger lands on the tab, so the list is there by the time the hold takes.
  const [wanted, setWanted] = useState(false);
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    enabled: wanted,
  });

  const { handlers, swallowed } = useTabHold(
    (point) => setAt(point),
    () => setWanted(true),
  );

  const actions = boardsToSwitch(projects.data?.projects ?? [], boardAt(pathname, workspaceId)).map(
    (board) => ({
      label: board.name,
      group: 'Boards',
      pressed: board.current,
      run: () => router.push(boardHref(workspaceId, board.id)),
    }),
  );

  const menu = (
    <ActionMenu
      at={at && actions.length > 0 ? at : null}
      actions={actions}
      label="Go to a board"
      opener={opener}
      onClose={() => setAt(null)}
    />
  );
  return { opener, handlers, swallowed, menu };
}
