'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { searchHref } from '../../lib/search-links.ts';
import { isSearchKey } from '../../lib/workspace-keys.ts';

/** The search box to put the caret in: the search page's own first, then the top bar's, if drawn. */
function searchField(): HTMLInputElement | null {
  const fields = [
    ...document.querySelectorAll<HTMLInputElement>('main input[name="q"]'),
    ...document.querySelectorAll<HTMLInputElement>('input[name="q"]'),
  ];
  return fields.find((field) => field.getClientRects().length > 0) ?? null;
}

/** How long to wait for the search page's box to be drawn after going there. */
const ARRIVE_MS = 2000;

/** The caret into the search box once it is drawn, for a moment after going to the page. */
function focusWhenDrawn() {
  const until = Date.now() + ARRIVE_MS;
  const look = () => {
    const field = searchField();
    if (field) field.focus();
    else if (Date.now() < until) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/**
 * / on any workspace page, as GitHub, Linear and Slack have it: the caret in
 * the search box, what was there selected to type over; where no box is
 * drawn (a phone's narrow top bar), the search page.
 */
export function SearchKey() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const router = useRouter();
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!isSearchKey(event) || busyElsewhere(event)) return;
      event.preventDefault();
      const field = searchField();
      if (field) {
        field.focus();
        field.select();
        return;
      }
      router.push(searchHref(workspaceId, ''));
      focusWhenDrawn();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [router, workspaceId]);
  return null;
}
