'use client';

import { useEffect } from 'react';

/** Past this many, the count reads "99+": the tab has room for little. */
const SHOWN_MAX = 99;
const COUNT_PREFIX = /^\(\d+\+?\) /;

/** The page's title with the unread count in front, "(3) Robis", or bare with none. */
export function titleWithCount(title: string, count: number): string {
  const bare = title.replace(COUNT_PREFIX, '');
  if (count <= 0) return bare;
  return `(${count > SHOWN_MAX ? `${SHOWN_MAX}+` : count}) ${bare}`;
}

type Badging = Navigator & {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/**
 * Unread notifications in the tab's title, as Slack and Gmail have them, so
 * a glance at another tab says something waits; and on the app's icon where
 * it is installed and the browser can badge it. Kept as pages change their
 * own titles, and taken off once the count is none or this is gone.
 */
export function useUnreadInTitle(count: number | null) {
  useEffect(() => {
    if (count === null) return;
    const apply = () => {
      const next = titleWithCount(document.title, count);
      if (next !== document.title) document.title = next;
    };
    apply();
    // A page that sets its own title (on navigating) gets the count back.
    const head = document.querySelector('head');
    const watcher = new MutationObserver(apply);
    if (head) watcher.observe(head, { subtree: true, childList: true, characterData: true });

    const badging = navigator as Badging;
    const badge = count > 0 ? badging.setAppBadge?.(count) : badging.clearAppBadge?.();
    // A browser that refuses (not installed, no permission) leaves the title to say it.
    void badge?.catch(() => undefined);

    return () => {
      watcher.disconnect();
      document.title = titleWithCount(document.title, 0);
    };
  }, [count]);
}
