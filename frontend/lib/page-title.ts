'use client';

import { useEffect, useRef } from 'react';
import { APP_TITLE, pageTitle } from './tab-title.ts';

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

/**
 * The tab of a page the server names in English (signing in, trying
 * Robis): in another language, the page names it again in that language
 * once it runs in the browser. In English it leaves the server's title be.
 */
export function useTranslatedTitle(locale: string, words: string) {
  usePageTitle(locale === 'en' ? null : words);
}
