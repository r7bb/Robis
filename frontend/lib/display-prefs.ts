import { resolveTheme, type Theme, type ThemeId, type ThemeTokens } from '@robis/shared';

/**
 * How someone likes the app to look on this device, whatever workspace
 * they are in: the theme (the workspace's, or always light, always dark,
 * following the system, or following the day), the size of the text, more contrast, and the
 * pattern of marks behind chat, off unless chosen. Kept
 * in this browser only: nothing about it is sent anywhere. No React here.
 */

export const THEME_CHOICES = ['workspace', 'light', 'dark', 'system', 'day'] as const;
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

/**
 * Follow the day, by this device's clock alone (no place is asked for):
 * light from seven, warmer light from five in the evening, dark from nine
 * at night until seven.
 */
export type DayPhase = 'day' | 'evening' | 'night';
const DAY_STARTS = 7;
const EVENING_STARTS = 17;
const NIGHT_STARTS = 21;

export function dayPhase(now: Date): DayPhase {
  const hour = now.getHours();
  if (hour >= DAY_STARTS && hour < EVENING_STARTS) return 'day';
  if (hour >= EVENING_STARTS && hour < NIGHT_STARTS) return 'evening';
  return 'night';
}

/** When the phase next changes: the next of seven, five or nine o'clock. */
export function nextPhaseChange(now: Date): Date {
  const next = new Date(now);
  next.setMinutes(0, 0, 0);
  const hour = [DAY_STARTS, EVENING_STARTS, NIGHT_STARTS].find((h) => h > now.getHours());
  if (hour === undefined) {
    next.setDate(next.getDate() + 1);
    next.setHours(DAY_STARTS);
  } else {
    next.setHours(hour);
  }
  return next;
}

/** The theme to show: the workspace's, or its counterpart when the person wants the other side. */
export function chooseTheme(
  choice: ThemeChoice,
  workspaceTheme: string | null | undefined,
  systemDark: boolean,
  phase: DayPhase = 'day',
): Theme {
  const theirs = resolveTheme(workspaceTheme);
  const wanted =
    choice === 'workspace'
      ? theirs.colorScheme
      : choice === 'system'
        ? systemDark
          ? 'dark'
          : 'light'
        : choice === 'day'
          ? phase === 'night'
            ? 'dark'
            : 'light'
          : choice;
  const theme = wanted === theirs.colorScheme ? theirs : resolveTheme(COUNTERPART[theirs.id]);
  return choice === 'day' && phase === 'evening' ? { ...theme, tokens: warm(theme.tokens) } : theme;
}

/** Lamplight: the amber the page and cards lean toward in the evening. */
const LAMPLIGHT = '255 214 170';
const SMALL_TEXT = 4.5;

/**
 * A light theme warmed for the evening: the page, cards and lines lean
 * toward lamplight, and grey words step toward the main ones until they
 * read at 4.5:1 again on both.
 */
export function warm(tokens: ThemeTokens): ThemeTokens {
  const surface = mix(tokens.surface, LAMPLIGHT, 0.22);
  const raised = mix(tokens.raised, LAMPLIGHT, 0.16);
  const legible = (ink: string) => {
    let colour = ink;
    for (let share = 0.1; share <= 1 && !readsOn(colour, surface, raised); share += 0.1) {
      colour = mix(ink, tokens.content, share);
    }
    return colour;
  };
  return {
    ...tokens,
    surface,
    raised,
    border: mix(tokens.border, LAMPLIGHT, 0.12),
    muted: legible(tokens.muted),
    faint: legible(tokens.faint),
  };
}

function readsOn(ink: string, ...grounds: string[]): boolean {
  return grounds.every((ground) => contrastOf(ink, ground) >= SMALL_TEXT);
}

function contrastOf(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function luminanceOf(rgb: string): number {
  const [r = 0, g = 0, b = 0] = rgb
    .trim()
    .split(/\s+/)
    .map((value) => {
      const c = Number(value) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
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
