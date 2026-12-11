'use client';

import { useEffect, useRef } from 'react';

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

/** Each open page or panel naming the tab, and when it first did: the latest wins. */
export type TitleClaim = { title: string; order: number };

/** The tab's title from what is open now: the newest claim, or plain Robis with none. */
export function topTitle(claims: Iterable<TitleClaim>): string {
  let top: TitleClaim | null = null;
  for (const claim of claims) if (!top || claim.order > top.order) top = claim;
  return top?.title ?? APP_TITLE;
}

const claims = new Map<symbol, TitleClaim>();
let opened = 0;
const show = () => {
  document.title = topTitle(claims.values());
};

/**
 * The tab's title while this page, or a panel over it (an issue's peek over
 * a board), is open; the one beneath comes back when it goes, and plain
 * Robis when nothing names the tab. Nothing until there is something to
 * name (still loading). A claim keeps its place when its words change, so
 * a board renamed under an open peek does not jump above it. The unread
 * count in front ("(3) …") is put back by `useUnreadInTitle`.
 */
export function usePageTitle(...parts: readonly (string | null | undefined)[]) {
  const title = parts.some((part) => part?.trim()) ? pageTitle(...parts) : null;
  const id = useRef(Symbol('title')).current;
  useEffect(() => {
    if (title) {
      opened += claims.has(id) ? 0 : 1;
      claims.set(id, { title, order: claims.get(id)?.order ?? opened });
    } else {
      claims.delete(id);
    }
    show();
  }, [id, title]);
  useEffect(
    () => () => {
      claims.delete(id);
      show();
    },
    [id],
  );
}
