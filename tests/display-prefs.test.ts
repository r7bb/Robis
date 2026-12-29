import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { THEME_IDS, THEMES } from '@robis/shared';
import {
  chooseTheme,
  DEFAULT_PREFS,
  dayPhase,
  mix,
  nextPhaseChange,
  readPrefs,
  strengthen,
  TEXT_SCALE,
  warm,
} from '@robis/web/lib/display-prefs.ts';

const css = readFileSync('frontend/app/globals.css', 'utf8');
const channels = (rgb: string) => rgb.split(' ').map(Number);

function luminance([r = 0, g = 0, b = 0]: number[]): number {
  const linear = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(channels(a)), luminance(channels(b))].sort(
    (x, y) => y - x,
  );
  return (light + 0.05) / (dark + 0.05);
}

describe('what is kept', () => {
  test('nothing stored, or anything unreadable, is the defaults', () => {
    expect(readPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(readPrefs('{not json')).toEqual(DEFAULT_PREFS);
    expect(readPrefs('{"theme":"neon","text":"huge","contrast":"yes"}')).toEqual(DEFAULT_PREFS);
  });

  test('what was chosen comes back as chosen', () => {
    expect(
      readPrefs('{"theme":"dark","text":"largest","contrast":true,"chatPattern":true}'),
    ).toEqual({
      theme: 'dark',
      text: 'largest',
      contrast: true,
      chatPattern: true,
    });
  });

  test('the pattern behind chat is off unless chosen, and only a true turns it on', () => {
    expect(DEFAULT_PREFS.chatPattern).toBe(false);
    expect(readPrefs('{"chatPattern":"yes"}').chatPattern).toBe(false);
    expect(readPrefs('{"theme":"dark"}').chatPattern).toBe(false);
  });
});

describe('the theme shown', () => {
  test('the workspace’s own, unless the person wants the other side', () => {
    expect(chooseTheme('workspace', 'forest', false).id).toBe('forest');
    expect(chooseTheme('dark', 'forest', false).id).toBe('forest');
    expect(chooseTheme('light', 'forest', false).id).toBe('meadow');
    expect(chooseTheme('dark', 'paper', false).id).toBe('midnight');
  });

  test('as the system follows the system', () => {
    expect(chooseTheme('system', 'midnight', false).id).toBe('paper');
    expect(chooseTheme('system', 'midnight', true).id).toBe('midnight');
  });

  test('every theme has a counterpart on the other side', () => {
    for (const id of THEME_IDS) {
      const other = THEMES[id].colorScheme === 'dark' ? 'light' : 'dark';
      expect(chooseTheme(other, id, false).colorScheme, id).toBe(other);
    }
  });

  test('the theme hook puts the person’s choice and contrast first', () => {
    const hook = readFileSync('frontend/lib/theme.ts', 'utf8');
    expect(hook).toContain('chooseTheme(prefs.theme, themeId, systemDark, phase)');
    expect(hook).toContain('useMedia(SYSTEM_MORE_CONTRAST) || prefs.contrast');
    expect(hook).toContain('[themeId, prefs.theme, systemDark, moreContrast, phase]');
  });
});

describe('more contrast', () => {
  test('grey words and lines move toward the main words, in every theme', () => {
    for (const id of THEME_IDS) {
      const tokens = THEMES[id].tokens;
      const strong = strengthen(tokens);
      for (const ink of ['muted', 'faint', 'border'] as const) {
        expect(contrast(strong[ink], tokens.surface), `${id} ${ink}`).toBeGreaterThan(
          contrast(tokens[ink], tokens.surface),
        );
      }
      // Muted words reach the 7:1 of WCAG AAA on the page; lines at least 3:1.
      expect(contrast(strong.muted, tokens.surface), `${id} muted`).toBeGreaterThanOrEqual(7);
      expect(contrast(strong.border, tokens.surface), `${id} border`).toBeGreaterThanOrEqual(3);
    }
  });

  test('mixing goes the share of the way, rounded', () => {
    expect(mix('0 0 0', '255 255 255', 0.5)).toBe('128 128 128');
  });

  test('the stylesheet’s values for pages with no workspace theme are the same sums', () => {
    const midnight = strengthen(THEMES.midnight.tokens);
    const paper = strengthen(THEMES.paper.tokens);
    for (const tokens of [midnight, paper]) {
      expect(css).toContain(
        `--muted: ${tokens.muted};\n  --faint: ${tokens.faint};\n  --border: ${tokens.border};`,
      );
      expect(css).toContain(
        `--muted: ${tokens.muted};\n    --faint: ${tokens.faint};\n    --border: ${tokens.border};`,
      );
    }
    expect(css).toContain(':root[data-contrast="more"] {');
    expect(css).toContain('@media (prefers-contrast: more) {');
  });
});

describe('text size', () => {
  test('three steps, each a root size the stylesheet sets', () => {
    expect(TEXT_SCALE).toEqual({ default: '100%', larger: '112.5%', largest: '125%' });
    expect(css).toContain(':root[data-text="larger"] {\n  font-size: 112.5%;');
    expect(css).toContain(':root[data-text="largest"] {\n  font-size: 125%;');
  });

  test('no text in the app is sized in pixels, so all of it follows', () => {
    const { Glob } = Bun;
    const found: string[] = [];
    for (const file of new Glob('frontend/{features,components,app,lib}/**/*.{ts,tsx}').scanSync(
      '.',
    )) {
      if (/text-\[[0-9.]+px\]/.test(readFileSync(file, 'utf8'))) found.push(file);
    }
    expect(found).toEqual([]);
  });

  test('a field on a touch screen stays at least 16px, and grows with the rest', () => {
    expect(css).toContain('font-size: max(16px, 1rem) !important;');
  });
});

describe('forced colours', () => {
  test('focus and chosen rows draw an outline in the system’s colours', () => {
    const block = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(block).toContain('outline: 2px solid CanvasText;');
    expect(block).toContain('outline: 1px solid Highlight;');
  });
});

describe('the Appearance section', () => {
  test('is on the page and applied on every page', () => {
    const layout = readFileSync('frontend/app/layout.tsx', 'utf8');
    expect(layout.match(/<DisplayApplier \/>/g)?.length).toBe(1);
    const setting = readFileSync('frontend/features/account/appearance-setting.tsx', 'utf8');
    expect(setting).toContain('type="radio"');
    expect(setting).toContain('type="checkbox"');
  });
});

describe('follow the day', () => {
  const at = (hour: number, minute = 0) => new Date(2027, 0, 12, hour, minute);

  test('day from seven, evening from five, night from nine, by this device’s clock', () => {
    expect(dayPhase(at(6, 59))).toBe('night');
    expect(dayPhase(at(7))).toBe('day');
    expect(dayPhase(at(16, 59))).toBe('day');
    expect(dayPhase(at(17))).toBe('evening');
    expect(dayPhase(at(20, 59))).toBe('evening');
    expect(dayPhase(at(21))).toBe('night');
    expect(dayPhase(at(0))).toBe('night');
  });

  test('the next change is the next of those hours, tomorrow’s seven after nine', () => {
    expect(nextPhaseChange(at(8, 30))).toEqual(at(17));
    expect(nextPhaseChange(at(17))).toEqual(at(21));
    expect(nextPhaseChange(at(3))).toEqual(at(7));
    expect(nextPhaseChange(at(22))).toEqual(new Date(2027, 0, 13, 7));
  });

  test('light by day, warmer light in the evening, dark at night', () => {
    const day = chooseTheme('day', 'midnight', true, 'day');
    expect(day.id).toBe('paper');
    expect(day.tokens).toEqual(THEMES.paper.tokens);
    const evening = chooseTheme('day', 'midnight', true, 'evening');
    expect(evening.id).toBe('paper');
    expect(evening.tokens.surface).not.toBe(THEMES.paper.tokens.surface);
    expect(chooseTheme('day', 'paper', false, 'night').id).toBe('midnight');
    // Other choices ignore the hour.
    expect(chooseTheme('light', 'midnight', false, 'night').id).toBe('paper');
  });

  test('evening warms the page toward amber and every word stays at 4.5:1 or more', () => {
    for (const id of THEME_IDS) {
      if (THEMES[id].colorScheme !== 'light') continue;
      const tokens = THEMES[id].tokens;
      const evening = warm(tokens);
      const [r, , b] = channels(evening.surface);
      const [r0, , b0] = channels(tokens.surface);
      expect((r ?? 0) - (b ?? 0), `${id} warmer`).toBeGreaterThan((r0 ?? 0) - (b0 ?? 0));
      for (const ink of ['content', 'muted', 'faint'] as const) {
        for (const ground of ['surface', 'raised'] as const) {
          expect(
            contrast(evening[ink], evening[ground]),
            `${id} ${ink} on ${ground}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  // Home has no workspace of its own: it keeps the shipped dark look for
  // anyone who left the theme as the workspace's, and follows any other
  // choice, so Light, As the system or Follow the day reach it too.
  test('home follows the person’s choice over the shipped theme', () => {
    const home = readFileSync('frontend/app/workspaces/page.tsx', 'utf8');
    expect(home).toContain('useApplyTheme(DEFAULT_THEME)');
    expect(chooseTheme('workspace', 'midnight', false).id).toBe('midnight');
    expect(chooseTheme('light', 'midnight', false).id).toBe('paper');
  });

  test('a stored follow the day comes back as chosen', () => {
    expect(readPrefs('{"theme":"day"}').theme).toBe('day');
  });
});
