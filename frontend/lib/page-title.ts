'use client';

import { useEffect } from 'react';

/** What every tab ends with, and all it says where a page names nothing of its own. */
export const APP_TITLE = 'Robis';

/** Longer than this, a part is cut: a tab has room for little. */
const PART_MAX = 60;

/**
 * A tab's title: what the page is about first, then Robis, so a row of tabs
 * and the browser's history tell pages apart ("REL-4 Fix the login · Robis").
 * Blank parts are left out; a long one is cut with an ellipsis.
 */
export function pageTitle(...parts: readonly (string | null | undefined)[]): string {
  const named = parts
    .map((part) => (part ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((part) => (part.length > PART_MAX ? `${part.slice(0, PART_MAX - 1)}…` : part));
  return [...named, APP_TITLE].join(' · ');
}

/**
 * The tab's title while this page is open, back to plain Robis when it
 * goes. Nothing until there is something to name (still loading). The
 * unread count in front ("(3) …") is put back by `useUnreadInTitle`.
 */
export function usePageTitle(...parts: readonly (string | null | undefined)[]) {
  const title = parts.some((part) => part?.trim()) ? pageTitle(...parts) : null;
  useEffect(() => {
    if (!title) return;
    document.title = title;
    return () => {
      document.title = APP_TITLE;
    };
  }, [title]);
}
