'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { recallRecentSearches } from '../../lib/recent-searches.ts';
import { searchHref } from '../../lib/search-links.ts';
import { useHoldMenu } from './use-hold-menu.tsx';

/**
 * The phone's Search tab, held: your recent searches in this workspace
 * above it, to run one again with a tap, and New search to start afresh.
 * Read again each time a finger lands, so a search just made is there.
 */
export function useSearchHold(workspaceId: string) {
  const router = useRouter();
  const { t } = useT();
  const [recent, setRecent] = useState<string[]>([]);

  const actions = [
    ...recent.map((query) => ({
      label: query,
      group: t('hold.recent'),
      run: () => router.push(searchHref(workspaceId, query)),
    })),
    { label: t('hold.newSearch'), run: () => router.push(searchHref(workspaceId, '')) },
  ];
  return useHoldMenu(actions, t('hold.searchAgain'), () => {
    void recallRecentSearches(workspaceId).then(setRecent);
  });
}
