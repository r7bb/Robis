import { resolveTheme, type Theme, type ThemeId, type ThemeTokens } from '@robis/shared';

/**
 * How someone likes the app to look on this device, whatever workspace
 * they are in: the theme (the workspace's, or always light, always dark,
 * or following the system), the size of the text, more contrast, and the
 * pattern of marks behind chat, off unless chosen. Kept
 * in this browser only: nothing about it is sent anywhere. No React here.
 */

export const THEME_CHOICES = ['workspace', 'light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

/** Three steps: as built, then an eighth and a quarter larger. */
export const TEXT_SIZES = ['default', 'larger', 'largest'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/** The root size each step sets; every size in the app is in rem, so all of it follows. */
export const TEXT_SCALE: Readonly<Record<TextSize, string>> = {
  default: '100%',
  larger: '112.5%',
  largest: '125%',
};

export type DisplayPrefs = {
  theme: ThemeChoice;
  text: TextSize;
  contrast: boolean;
  chatPattern: boolean;
};

export const DEFAULT_PREFS: DisplayPrefs = {
  theme: 'workspace',
  text: 'default',
  contrast: false,
  chatPattern: false,
};

export const PREFS_KEY = 'robis:display';

/** Whatever was stored, read safely: anything unknown is the default. */
export function readPrefs(raw: string | null): DisplayPrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof DisplayPrefs, unknown>>;
    return {
      theme: oneOf(THEME_CHOICES, value.theme, DEFAULT_PREFS.theme),
      text: oneOf(TEXT_SIZES, value.text, DEFAULT_PREFS.text),
      contrast: value.contrast === true,
      chatPattern: value.chatPattern === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function oneOf<T extends string>(choices: readonly T[], value: unknown, fallback: T): T {
  return choices.includes(value as T) ? (value as T) : fallback;
}

/**
 * Each theme's counterpart on the other side, light or dark, so someone
 * who always wants light still gets something of the workspace's look.
 */
const COUNTERPART: Readonly<Record<ThemeId, ThemeId>> = {
  midnight: 'paper',
  graphite: 'mist',
  forest: 'meadow',
  ember: 'paper',
  orchid: 'daylight',
  paper: 'midnight',
  daylight: 'midnight',
  mist: 'graphite',
  meadow: 'forest',
};

/** The theme to show: the workspace's, or its counterpart when the person wants the other side. */
export function chooseTheme(
  choice: ThemeChoice,
  workspaceTheme: string | null | undefined,
  systemDark: boolean,
): Theme {
  const theirs = resolveTheme(workspaceTheme);
  const wanted =
    choice === 'workspace'
      ? theirs.colorScheme
      : choice === 'system'
        ? systemDark
          ? 'dark'
          : 'light'
        : choice;
  return wanted === theirs.colorScheme ? theirs : resolveTheme(COUNTERPART[theirs.id]);
}

/**
 * A theme's words and lines with more contrast: secondary words take most
 * of the way to the main ones, the faintest take the secondary ones' place,
 * and lines are drawn half way to the words, so edges show too.
 */
export function strengthen(tokens: ThemeTokens): ThemeTokens {
  return {
    ...tokens,
    muted: mix(tokens.muted, tokens.content, 0.6),
    faint: mix(tokens.faint, tokens.content, 0.45),
    border: mix(tokens.border, tokens.content, 0.45),
  };
}

/** "r g b" channels, `share` of the way from one colour to another, rounded. */
export function mix(from: string, to: string, share: number): string {
  const a = from.trim().split(/\s+/).map(Number);
  const b = to.trim().split(/\s+/).map(Number);
  return a
    .map((value, index) => Math.round(value + ((b[index] ?? value) - value) * share))
    .join(' ');
}
