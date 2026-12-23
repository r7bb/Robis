/**
 * Workspace themes.
 *
 * Colours are stored as space-separated RGB channels rather than hex, because
 * Tailwind composes them as `rgb(var(--token) / <alpha-value>)` -- which is
 * what lets `bg-raised/50` keep working once the value comes from a variable.
 *
 * Only surface and accent colours are themed. Status colours (error, warning,
 * success) stay fixed across every theme: they carry meaning, and a red that
 * shifts per workspace is a red nobody learns to read.
 */

export const THEME_IDS = [
  'midnight',
  'paper',
  'graphite',
  'forest',
  'ember',
  'orchid',
  'daylight',
  'mist',
  'meadow',
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME: ThemeId = 'midnight';

export type ThemeTokens = {
  /** Page background. */
  surface: string;
  /** Cards, inputs, anything lifted off the page. */
  raised: string;
  border: string;
  /** Primary text. */
  content: string;
  /** Secondary text: labels, metadata. */
  muted: string;
  /** Tertiary text: hints, counts. */
  faint: string;
  accent: string;
  accentHover: string;
  /** Accent tinted for text on a dark-or-light surface. */
  accentSoft: string;
  /** Text placed on top of `accent`. */
  accentContrast: string;
};

export type Theme = {
  id: ThemeId;
  label: string;
  /** Drives form controls and scrollbars; must match the surface. */
  colorScheme: 'dark' | 'light';
  /** Shown in the picker so a theme is recognisable before it is applied. */
  swatch: string;
  tokens: ThemeTokens;
};

export const THEMES: Record<ThemeId, Theme> = {
  // Paper: black words and black buttons on a soft grey-white, with cards a
  // step lighter, so the colour in the interface is the work itself (labels,
  // statuses, the colour family's bright blocks) rather than the chrome.
  // Toned down from near-white on 2026-12-23: the first version glared.
  // The deep green is for accent words and focus rings: lime itself is a
  // block colour, too pale to read as a line on a light page. The public
  // pages wear the same values (`[data-paper]` in globals.css).
  paper: {
    id: 'paper',
    label: 'Paper',
    colorScheme: 'light',
    swatch: '#141414',
    tokens: {
      surface: '233 233 228',
      raised: '246 246 242',
      border: '206 206 200',
      content: '14 14 14',
      muted: '66 66 63',
      faint: '86 86 83',
      accent: '14 14 14',
      // Lighter on hover: the words on it are near-white.
      accentHover: '52 52 50',
      accentSoft: '50 84 10',
      accentContrast: '246 246 242',
    },
  },

  midnight: {
    id: 'midnight',
    label: 'Midnight',
    colorScheme: 'dark',
    swatch: '#bef246',
    // Softer, warmer neutrals than the blue slate it had (idea 8): the
    // interface recedes and the work in it reads first. The accent is a
    // bright lime with near-black words on it (indigo until 2026-12-23,
    // then briefly cobalt): black and one lively colour, the same lime as
    // the colour family's brightest block.
    tokens: {
      surface: '15 15 17',
      raised: '23 23 26',
      border: '40 40 44',
      content: '231 229 226',
      muted: '166 162 158',
      faint: '145 141 137',
      accent: '190 242 70',
      // Lighter on hover: the words on it are near-black, so a lighter
      // shade only adds contrast.
      accentHover: '212 250 120',
      accentSoft: '205 245 120',
      accentContrast: '18 22 6',
    },
  },

  graphite: {
    id: 'graphite',
    label: 'Graphite',
    colorScheme: 'dark',
    swatch: '#14b8a6',
    tokens: {
      surface: '17 19 21',
      raised: '26 29 33',
      border: '44 48 54',
      content: '228 231 235',
      muted: '156 163 172',
      faint: '143 149 156',
      accent: '20 184 166',
      accentHover: '45 212 191',
      accentSoft: '94 234 212',
      accentContrast: '4 22 20',
    },
  },

  forest: {
    id: 'forest',
    label: 'Forest',
    colorScheme: 'dark',
    swatch: '#22c55e',
    tokens: {
      surface: '11 20 16',
      raised: '17 30 24',
      border: '30 51 41',
      content: '220 236 227',
      muted: '143 176 158',
      faint: '125 153 138',
      accent: '34 197 94',
      accentHover: '74 222 128',
      accentSoft: '134 239 172',
      accentContrast: '4 20 11',
    },
  },

  ember: {
    id: 'ember',
    label: 'Ember',
    colorScheme: 'dark',
    swatch: '#f97316',
    tokens: {
      surface: '23 17 13',
      raised: '33 25 19',
      border: '56 42 31',
      content: '240 231 222',
      muted: '186 163 143',
      faint: '161 143 128',
      accent: '249 115 22',
      accentHover: '251 146 60',
      accentSoft: '253 186 116',
      accentContrast: '25 12 3',
    },
  },

  orchid: {
    id: 'orchid',
    label: 'Orchid',
    colorScheme: 'dark',
    swatch: '#d946ef',
    tokens: {
      surface: '19 14 25',
      raised: '28 21 37',
      border: '48 36 62',
      content: '234 226 243',
      muted: '176 160 194',
      faint: '152 138 168',
      accent: '217 70 239',
      accentHover: '232 121 249',
      accentSoft: '240 171 252',
      accentContrast: '26 6 30',
    },
  },

  daylight: {
    id: 'daylight',
    label: 'Daylight',
    colorScheme: 'light',
    swatch: '#4d7c0f',
    tokens: {
      surface: '248 250 252',
      raised: '255 255 255',
      border: '226 232 240',
      content: '15 23 42',
      muted: '71 85 105',
      faint: '88 102 122',
      // Midnight's lime, taken deep enough to work as a line and a focus
      // ring on white as well as a button: bright lime on white is barely
      // there. The bright blocks in light themes come from the colour
      // family instead.
      accent: '77 124 15',
      // Light surfaces need the hover to go *darker*, not lighter; each theme
      // supplies its own so the direction is a property of the palette.
      accentHover: '63 98 18',
      accentSoft: '63 98 18',
      accentContrast: '255 255 255',
    },
  },

  // Light, but not white: the page is tinted and cards sit a shade lighter
  // on it, so the eye has somewhere softer to rest than paper.
  mist: {
    id: 'mist',
    label: 'Mist',
    colorScheme: 'light',
    swatch: '#5458d6',
    tokens: {
      surface: '236 239 247',
      raised: '246 247 252',
      border: '212 218 233',
      content: '22 27 45',
      muted: '70 78 102',
      faint: '84 92 116',
      accent: '84 88 214',
      accentHover: '67 66 190',
      accentSoft: '67 66 190',
      accentContrast: '255 255 255',
    },
  },

  meadow: {
    id: 'meadow',
    label: 'Meadow',
    colorScheme: 'light',
    swatch: '#15803d',
    tokens: {
      surface: '235 243 237',
      raised: '246 250 246',
      border: '207 223 212',
      content: '19 36 27',
      muted: '62 87 73',
      faint: '76 99 86',
      accent: '21 128 61',
      accentHover: '22 101 52',
      accentSoft: '22 101 52',
      accentContrast: '255 255 255',
    },
  },
};

export const THEME_LIST: Theme[] = THEME_IDS.map((id) => THEMES[id]);

/** Unknown or missing ids fall back rather than rendering an unstyled page. */
export function resolveTheme(id: string | null | undefined): Theme {
  return THEMES[(id ?? '') as ThemeId] ?? THEMES[DEFAULT_THEME];
}

/** CSS custom properties for a theme, keyed as they appear in stylesheets. */
export function themeVariables(theme: Theme): Record<string, string> {
  return {
    '--surface': theme.tokens.surface,
    '--raised': theme.tokens.raised,
    '--border': theme.tokens.border,
    '--content': theme.tokens.content,
    '--muted': theme.tokens.muted,
    '--faint': theme.tokens.faint,
    '--accent': theme.tokens.accent,
    '--accent-hover': theme.tokens.accentHover,
    '--accent-soft': theme.tokens.accentSoft,
    '--accent-contrast': theme.tokens.accentContrast,
  };
}
