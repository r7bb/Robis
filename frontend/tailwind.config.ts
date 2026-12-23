import type { Config } from 'tailwindcss';

/**
 * Colours resolve through CSS variables so a workspace theme can swap them at
 * runtime. The `rgb(var(--x) / <alpha-value>)` form is what keeps opacity
 * modifiers like `bg-raised/50` working against a variable.
 *
 * Status colours (red, amber, emerald) are deliberately left as Tailwind's
 * defaults: they carry meaning, and a red that shifts per workspace is a red
 * nobody learns to read.
 */
const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  // `lib` too: the tint classes are written out in lib/tints.ts and only
  // looked up elsewhere, so the scanner has to read them there.
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './features/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      /*
       * A screen big enough for the home to sit on it whole, with no page
       * scroll: from a laptop up. Smaller ones scroll as a normal page.
       */
      screens: {
        fit: { raw: '(min-width: 1024px) and (min-height: 680px)' },
      },
      /*
       * Radius and elevation read tokens the signed-in app sets on its
       * `data-app` wrapper (docs/DESIGN.md). Outside it, on the landing
       * pages, each falls back to Tailwind's own value, so they are unchanged.
       */
      borderRadius: {
        DEFAULT: 'var(--radius-xs, 0.25rem)',
        sm: 'var(--radius-sm, 0.125rem)',
        md: 'var(--radius-md, 0.375rem)',
        lg: 'var(--radius-lg, 0.5rem)',
        xl: 'var(--radius-xl, 0.75rem)',
        '2xl': 'var(--radius-2xl, 1rem)',
      },
      boxShadow: {
        sm: 'var(--shadow-card, 0 1px 2px 0 rgb(0 0 0 / 0.05))',
        lg: 'var(--shadow-pop, 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1))',
        xl: 'var(--shadow-pop, 0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1))',
        '2xl': 'var(--shadow-dialog, 0 25px 50px -12px rgb(0 0 0 / 0.25))',
        card: 'var(--shadow-card, 0 1px 2px 0 rgb(0 0 0 / 0.05))',
        pop: 'var(--shadow-pop, 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1))',
        dialog: 'var(--shadow-dialog, 0 25px 50px -12px rgb(0 0 0 / 0.25))',
      },
      colors: {
        surface: token('surface'),
        /** The public pages' fixed near-black (globals.css `:root`); no theme sets it. */
        'surface-deep': token('surface-deep'),
        raised: token('raised'),
        line: token('border'),
        content: token('content'),
        muted: token('muted'),
        faint: token('faint'),
        accent: {
          DEFAULT: token('accent'),
          hover: token('accent-hover'),
          soft: token('accent-soft'),
          contrast: token('accent-contrast'),
        },
        /**
         * The colour family (globals.css): `bg-tint-lime` for the block,
         * `text-tint-lime-ink` for what sits on it. Deep in dark schemes,
         * bright in light ones and under `data-tints="bright"`.
         */
        tint: Object.fromEntries(
          ['lime', 'coral', 'sky', 'sage', 'amber', 'lilac'].flatMap((name) => [
            [name, token(`tint-${name}`)],
            [`${name}-ink`, token(`tint-${name}-ink`)],
            [`${name}-name`, token(`tint-${name}-name`)],
          ]),
        ),
        /** Your own chat messages' bubble (globals.css `--bubble-mine`), lime on either scheme. */
        'bubble-mine': token('bubble-mine'),
        /**
         * Destructive actions and errors. Literal values rather than
         * variables, for the reason above: this red means the same thing in
         * every theme, so it must not move with one.
         */
        danger: {
          // Red 600 rather than 500: white on it is 4.8:1, past the 4.5:1 a
          // button label needs (500 was 3.8:1).
          DEFAULT: '#dc2626',
          hover: '#b91c1c',
          /**
           * Red text on a themed surface, where the solid fill is too heavy.
           * The one red that does follow the scheme: a light red is
           * unreadable on a white page and a deep one on a dark page
           * (globals.css, `--danger-soft`).
           */
          soft: 'rgb(var(--danger-soft) / <alpha-value>)',
          contrast: '#ffffff',
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
