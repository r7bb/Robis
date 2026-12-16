'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { recallRecentSearches } from '../../lib/recent-searches.ts';
import { searchHref } from '../../lib/search-links.ts';
import { useTabHold } from './use-tab-hold.ts';

/**
 * The phone's Search tab, held: your recent searches in this workspace
 * above it, to run one again with a tap, and New search to start afresh.
 * Read again each time a finger lands, so a search just made is there.
 */
export function useSearchHold(workspaceId: string) {
  const router = useRouter();
  const opener = useRef<HTMLAnchorElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const { handlers, swallowed } = useTabHold(
    (point) => setAt(point),
    () => {
      void recallRecentSearches(workspaceId).then(setRecent);
    },
  );

  const actions = [
    ...recent.map((query) => ({
      label: query,
      group: 'Recent searches',
      run: () => router.push(searchHref(workspaceId, query)),
    })),
    { label: 'New search', run: () => router.push(searchHref(workspaceId, '')) },
  ];

  const menu = (
    <ActionMenu
      at={at}
      actions={actions}
      label="Search again"
      opener={opener}
      onClose={() => setAt(null)}
    />
  );
  return { opener, handlers, swallowed, menu };
}
