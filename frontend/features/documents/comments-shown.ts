'use client';

import { useCallback, useEffect, useState } from 'react';

/** Where this device keeps whether comments show under documents. */
const STORAGE_KEY = 'robis:doc-comments';
const HIDDEN = 'hidden';
/** A link to one comment (from the inbox or an email) names it so. */
const COMMENT_LINK = '#doc-comment-';

/**
 * Whether a document's comments show: yes unless hidden on this device,
 * and always when the address points at one of them, so a link to a
 * comment never lands on nothing.
 */
export function commentsShown(stored: string | null, hash: string): boolean {
  if (hash.startsWith(COMMENT_LINK)) return true;
  return stored !== HIDDEN;
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    // Private mode: nothing kept, so the comments show.
    return null;
  }
}

/**
 * The comments' show or hide choice, kept on this device for every document.
 * `shown` is null until the device's choice is read after the page arrives,
 * so a device that hides them never fetches them first; a link to a comment
 * followed while the page is open shows them too.
 */
export function useCommentsShown(): { shown: boolean | null; toggle: () => void } {
  const [shown, setShown] = useState<boolean | null>(null);

  useEffect(() => {
    const read = () => setShown(commentsShown(readStored(), window.location.hash));
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const toggle = useCallback(() => {
    const next = shown === false;
    try {
      if (next) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, HIDDEN);
    } catch {
      // Private mode: the choice holds until the page is left.
    }
    setShown(next);
  }, [shown]);

  return { shown, toggle };
}
