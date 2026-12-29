'use client';

import { DEFAULT_THEME, resolveTheme, type ThemeId, themeVariables } from '@robis/shared';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  chooseTheme,
  type DayPhase,
  dayPhase,
  nextPhaseChange,
  strengthen,
} from './display-prefs.ts';
import {
  SYSTEM_DARK,
  SYSTEM_MORE_CONTRAST,
  useDisplayPrefs,
  useMedia,
} from './use-display-prefs.ts';

/**
 * Apply a workspace's theme to the document.
 *
 * Variables go on `documentElement` rather than a wrapper, because the page
 * background is painted by `body` and a scoped wrapper would leave the area
 * outside it unthemed. `globals.css` ships the default inline, so the first
 * paint is already correct and switching only ever overwrites.
 *
 * The person's own choices on this device come first (lib/display-prefs.ts):
 * always light, always dark or as the system is takes the workspace theme's
 * counterpart when it is the other side, following the day changes side
 * (and warms in the evening) by the clock, and more contrast, chosen or
 * asked for by the system, strengthens its words and lines.
 */
export function useApplyTheme(themeId: ThemeId | string | null | undefined) {
  const prefs = useDisplayPrefs();
  const systemDark = useMedia(SYSTEM_DARK);
  const moreContrast = useMedia(SYSTEM_MORE_CONTRAST) || prefs.contrast;
  const phase = useDayPhase(prefs.theme === 'day');
  useEffect(() => {
    const chosen = chooseTheme(prefs.theme, themeId, systemDark, phase);
    const theme = moreContrast ? { ...chosen, tokens: strengthen(chosen.tokens) } : chosen;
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
    // The browser's own bar and a home-screen app's status bar take the
    // page's colour, not the default dark one the layout ships.
    paintThemeColor(hexOfChannels(theme.tokens.surface));
    // Taken off again once the themed page goes, so going Back from a
    // workspace to a public page does not paint that page in its theme.
    // A page that keeps one applies it again in the same pass.
    return () => clearTheme(root);
  }, [themeId, prefs.theme, systemDark, moreContrast, phase]);
}

/** A second past the change, so the clock has surely turned. */
const AFTER_CHANGE_MS = 1000;

/**
 * The part of the day, kept current only while it is followed: one timer
 * set for the next change, not a check every minute, and a look at the
 * clock when the page is shown again, since timers wait while a laptop
 * sleeps.
 */
function useDayPhase(following: boolean): DayPhase {
  const [phase, setPhase] = useState<DayPhase>(() => dayPhase(new Date()));
  useEffect(() => {
    if (!following) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer);
      const now = new Date();
      setPhase(dayPhase(now));
      timer = setTimeout(look, nextPhaseChange(now).getTime() - now.getTime() + AFTER_CHANGE_MS);
    };
    const shown = () => {
      if (document.visibilityState === 'visible') look();
    };
    look();
    document.addEventListener('visibilitychange', shown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [following]);
  return phase;
}

/** What applying a theme writes on the document, as far as undoing it needs. */
export type ThemedRoot = {
  style: Pick<CSSStyleDeclaration, 'removeProperty'> & { colorScheme: string };
  dataset: DOMStringMap;
};

/** Takes a theme off the document, back to what the layout ships (the default). */
export function clearTheme(root: ThemedRoot, paint: (colour: string) => void = paintThemeColor) {
  const shipped = resolveTheme(DEFAULT_THEME);
  for (const property of Object.keys(themeVariables(shipped))) root.style.removeProperty(property);
  root.style.colorScheme = '';
  delete root.dataset.theme;
  root.dataset.scheme = shipped.colorScheme;
  paint(hexOfChannels(shipped.tokens.surface));
}

/** "15 15 17", the channels a theme token holds, as "#0f0f11". */
export function hexOfChannels(channels: string): string {
  const hex = channels
    .trim()
    .split(/\s+/)
    .map((part) =>
      Math.max(0, Math.min(255, Number(part) || 0))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
  return `#${hex}`;
}

/** Every theme-color meta the page has says this colour; one is made if there is none. */
function paintThemeColor(colour: string) {
  const found = document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (found.length > 0) {
    found.forEach((meta) => {
      meta.content = colour;
    });
    return;
  }
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = colour;
  document.head.append(meta);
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
