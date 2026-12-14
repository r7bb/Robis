'use client';

import { DEFAULT_THEME, resolveTheme, type ThemeId, themeVariables } from '@robis/shared';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * Apply a workspace's theme to the document.
 *
 * Variables go on `documentElement` rather than a wrapper, because the page
 * background is painted by `body` and a scoped wrapper would leave the area
 * outside it unthemed. `globals.css` ships the default inline, so the first
 * paint is already correct and switching only ever overwrites.
 */
export function useApplyTheme(themeId: ThemeId | string | null | undefined) {
  useEffect(() => {
    const theme = resolveTheme(themeId);
    const root = document.documentElement;

    for (const [property, value] of Object.entries(themeVariables(theme))) {
      root.style.setProperty(property, value);
    }

    // Drives native controls and scrollbars; without it a light theme keeps
    // dark dropdowns.
    root.style.colorScheme = theme.colorScheme;
    root.dataset.theme = theme.id;
    // Lets status and label colours, chosen for dark themes, deepen on a
    // light one, where their pale shades fall below 4.5:1 (C9).
    root.dataset.scheme = theme.colorScheme;
  }, [themeId]);
}

/**
 * Remember the last theme seen, so navigating between workspaces does not
 * flash the default while the new one loads.
 */
const STORAGE_KEY = 'robis:last-theme';

export function rememberTheme(themeId: string | null | undefined) {
  if (typeof window === 'undefined' || !themeId) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, themeId);
  } catch {
    // Private mode and disabled storage are not worth failing a render over.
  }
}

export function lastTheme(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    return resolveTheme(window.localStorage.getItem(STORAGE_KEY)).id;
  } catch {
    return DEFAULT_THEME;
  }
}

const noSubscription = () => () => {};

/**
 * The last theme seen, for a value that reaches the page itself (the
 * sidebar's theme picker): the default while hydrating, as the server has no
 * storage to read, then the remembered one. Reading storage in the first
 * render instead made the browser's page differ from the server's for anyone
 * whose last workspace had a theme of its own (React error 418).
 */
export function useLastTheme(): ThemeId {
  return useSyncExternalStore(noSubscription, lastTheme, () => DEFAULT_THEME);
}
