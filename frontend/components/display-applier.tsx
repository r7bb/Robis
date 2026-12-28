'use client';

import { useEffect } from 'react';
import { useDisplayPrefs } from '../lib/use-display-prefs.ts';

/**
 * Puts this person's text size and contrast on the page, on every page:
 * the root's size (all sizes are in rem) and a mark the stylesheet reads
 * for more contrast where no workspace theme is applied, and one for the
 * pattern behind chat, which `features/chat/chat.css` draws only under it. Their theme is
 * applied with the workspace's (lib/theme.ts). Mounted once, in the root
 * layout.
 */
export function DisplayApplier() {
  const { text, contrast, chatPattern } = useDisplayPrefs();
  useEffect(() => {
    const root = document.documentElement;
    if (text === 'default') delete root.dataset.text;
    else root.dataset.text = text;
    if (contrast) root.dataset.contrast = 'more';
    else delete root.dataset.contrast;
    if (chatPattern) root.dataset.chatPattern = 'on';
    else delete root.dataset.chatPattern;
  }, [text, contrast, chatPattern]);
  return null;
}
