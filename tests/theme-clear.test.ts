import { describe, expect, test } from 'bun:test';
import { clearTheme, type ThemedRoot } from '@robis/web/lib/theme.ts';

/**
 * A workspace's theme is written on the whole document. Leaving the app for
 * a public page (Back from a workspace to the landing, say) must take it off
 * again, or a light theme turns the landing's dark parts light.
 */

function themedRoot(): ThemedRoot & { properties: Map<string, string> } {
  const properties = new Map<string, string>([
    ['--surface', '244 244 240'],
    ['--content', '20 20 20'],
    ['--accent', '40 90 200'],
    ['--morph-ease', 'linear(0, 1)'],
  ]);
  return {
    properties,
    style: {
      colorScheme: 'light',
      removeProperty: (name: string) => {
        const was = properties.get(name) ?? '';
        properties.delete(name);
        return was;
      },
    },
    dataset: { theme: 'mist', scheme: 'light' },
  };
}

describe('taking a workspace theme off the document', () => {
  test('removes every theme colour and the colour scheme', () => {
    const root = themedRoot();
    clearTheme(root, () => {});
    expect(root.properties.has('--surface')).toBe(false);
    expect(root.properties.has('--content')).toBe(false);
    expect(root.properties.has('--accent')).toBe(false);
    expect(root.style.colorScheme).toBe('');
  });

  test('leaves properties that are not the theme alone', () => {
    const root = themedRoot();
    clearTheme(root, () => {});
    expect(root.properties.get('--morph-ease')).toBe('linear(0, 1)');
  });

  test('returns the document to what the layout ships: no theme name, a dark scheme', () => {
    const root = themedRoot();
    clearTheme(root, () => {});
    expect(root.dataset.theme).toBeUndefined();
    expect(root.dataset.scheme).toBe('dark');
  });

  test("paints the browser's bar in the layout's own colour", () => {
    const painted: string[] = [];
    clearTheme(themedRoot(), (colour) => painted.push(colour));
    expect(painted).toEqual(['#0f0f11']);
  });
});
