'use client';

import { useRef, useState } from 'react';
import { ActionMenu, type MenuClose, type MenuPoint } from '../../components/action-menu.tsx';
import type { MenuAction } from '../../lib/proxy-actions.ts';
import { useTabHold } from './use-tab-hold.ts';

/**
 * A phone tab's menu, opened by holding the tab: the Boards, Chat and
 * Search tabs each give their actions and share the rest.
 *
 * A hold with nothing to offer yet (the list still on its way) opens
 * nothing and is not a hold, so the tap still goes, and no menu turns up
 * later on its own. Put away by a dismissal, focus returns to the tab.
 */
export function useHoldMenu(actions: readonly MenuAction[], label: string, onStart?: () => void) {
  const opener = useRef<HTMLAnchorElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const offered = useRef(actions.length);
  offered.current = actions.length;

  const { handlers, swallowed } = useTabHold((point) => {
    if (offered.current === 0) return false;
    setAt(point);
    return true;
  }, onStart);

  const onClose = (how: MenuClose) => {
    setAt(null);
    if (how === 'dismissed') opener.current?.focus();
  };

  const menu = (
    <ActionMenu
      at={at && actions.length > 0 ? at : null}
      actions={actions}
      label={label}
      opener={opener}
      onClose={onClose}
      grow
    />
  );
  // The tab pressed again while its menu is up: going somewhere puts it away.
  const close = () => setAt(null);
  return { opener, handlers, swallowed, close, menu };
}
