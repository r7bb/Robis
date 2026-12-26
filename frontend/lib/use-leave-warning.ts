'use client';

import { useEffect } from 'react';

/** Whether a click on this link leaves the page in this tab. */
function leavesThisPage(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element | null)?.closest?.('a[href]');
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self'))
    return false;
  // Elsewhere on the web, the tab's own leave warning asks; mail, phone
  // and download links do not leave at all.
  if (link.origin !== window.location.origin || link.hasAttribute('download')) return false;
  return link.pathname !== window.location.pathname;
}

/**
 * Asks before unsaved work is left behind: when the tab closes or reloads
 * (the browser's own question), and when a link in the app is followed
 * (`question`, answered with OK to leave anyway).
 */
export function useLeaveWarning(unsaved: boolean, question: string) {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    const guard = (event: MouseEvent) => {
      if (!leavesThisPage(event)) return;
      if (window.confirm(question)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', warn);
    // Captured on the document, before the app's own link handling sees the click.
    document.addEventListener('click', guard, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guard, true);
    };
  }, [unsaved, question]);
}
