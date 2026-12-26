import type { ReactNode } from 'react';
import { RequireAvatar } from '../../../components/require-avatar.tsx';
import { CommandProvider } from '../../../features/command/command-provider.tsx';
import { SaphaPanelProvider } from '../../../features/sapha/panel/sapha-panel-provider.tsx';
import { TrashedNotice } from '../../../features/trash/trashed-notice.tsx';
import { GoToKeys } from '../../../features/workspace/go-to-keys.tsx';
import { RememberWorkspace } from '../../../features/workspace/remember-workspace.tsx';
import { SearchKey } from '../../../features/workspace/search-key.tsx';

/**
 * Shared by every workspace page: see `RequireAvatar`, the command palette
 * (C2), which opens with Ctrl K or Cmd K on any of them, and Sapha's panel,
 * with Ctrl J or Cmd J, G then a letter to go to a page, and / to search.
 * The note that a deleted issue went to the Trash lives here too, so it
 * outlives the issue page that leaves for the board.
 */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <SaphaPanelProvider>
      <CommandProvider>
        <RequireAvatar>{children}</RequireAvatar>
        <GoToKeys />
        <SearchKey />
        <RememberWorkspace />
        <TrashedNotice />
      </CommandProvider>
    </SaphaPanelProvider>
  );
}
