import type { Tint } from '../../lib/tints.ts';
import { REPO } from '../landing/repo.ts';

/**
 * The words of the accessibility page (`/accessibility`): what Robis does
 * for people who use it in different ways, how that is checked, and what is
 * still missing. A statement of what is built and measured, never a claim
 * of conformance or certification. Each group names the What's new entry
 * that shipped it, so the tests hold every line to something that exists
 * (tests/accessibility-page.test.ts). Plain data, checked without React.
 */

export const ACCESSIBILITY_PATH = '/accessibility';

export const INTRO = {
  title: 'Accessibility',
  lead: 'What Robis does for people who see, move and read in different ways, how it is checked, and what is still missing. It describes what is built and measured; it is not a claim of conformance.',
} as const;

export type AccessGroup = {
  readonly title: string;
  readonly tint: Tint;
  readonly lines: readonly string[];
  /** The title of a What's new entry that shipped part of it. */
  readonly entry: string;
};

export const GROUPS: readonly AccessGroup[] = [
  {
    title: 'Set it to suit you',
    tint: 'lime',
    lines: [
      'Appearance in Account: the workspace’s theme, or always light, dark or your system’s.',
      'Text in three sizes, and more contrast for small grey words and borders.',
      'More contrast and reduced motion follow your system’s settings on their own.',
      'With forced colours on, focus and the chosen item keep a visible outline.',
    ],
    entry: 'Your own theme, text size and contrast',
  },
  {
    title: 'By keyboard',
    tint: 'sky',
    lines: [
      'Every page lists its keys on ?, and menus show the key that does the same.',
      'Every dialog opens, works and closes by keyboard, and gives focus back where it was.',
      'The board, the calendar, the inbox, search and the whiteboard each have their own keys.',
    ],
    entry: 'Every page lists its keyboard shortcuts on ?',
  },
  {
    title: 'With a screen reader',
    tint: 'sage',
    lines: [
      'Every page names its browser tab, and headings run in order.',
      'Controls carry names, and a single key shortcut is announced with them.',
      'Voice notes show their words under them.',
    ],
    entry: 'Every page names its browser tab',
  },
  {
    title: 'Easier to press, calmer to watch',
    tint: 'amber',
    lines: [
      'Controls are at least 24 pixels with a mouse and 44 on a touch screen.',
      'Motion is kept to what explains a change. When your system asks for reduced motion, entrances and the page’s glide stand still, and the landing’s moving parts can be paused.',
    ],
    entry: 'Small controls are easier to press, and the accessibility check now covers WCAG 2.2',
  },
];

export const CHECKS_TITLE = 'How it is checked';

export const CHECKS: readonly string[] = [
  'On every change, a browser check runs axe-core with the WCAG 2.0, 2.1 and 2.2 A and AA rules on each screen the tests visit, signed in and out, on a light and a dark theme. A serious finding stops the change.',
  'Tests work out the contrast of every theme’s colours, with and without more contrast, and fail below 4.5 to 1 for text.',
  'Lighthouse is run by hand on the public pages and newer screens after larger changes.',
];

export const GAPS_TITLE = 'Not there yet';

export const GAPS: readonly string[] = [
  'Live huddle calls have no captions. The panel shows who is speaking.',
  'Nobody outside the project has audited Robis, and it has not yet been tested with disabled people.',
  'Automated checks find only some problems. Many need a person to notice them.',
];

export const REPORT = {
  title: 'Tell us what gets in your way',
  lead: 'Open an issue on GitHub with the page and what happened. You do not need to say why it matters to you.',
  label: 'Open an issue',
  href: `${REPO}/issues/new`,
} as const;
