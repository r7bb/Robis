/**
 * The sections of your account page, in the order the page shows them, in
 * the groups the page's Jump to list shows. One list for that list and for
 * the command palette, so a setting found one way is found the other.
 * `tests/account-sections.test.ts` checks each id is on the page, in order.
 * The titles here are English, as the palette is; the page and its Jump to
 * list say them in the reader's language through `account.section.<id>`
 * and `account.group.<id>`, which a test holds to the same English.
 */

import type { MessageKey } from './i18n/messages/en.ts';

type AccountSection = {
  id: string;
  title: string;
  /** What the palette offers it as, where its own name would not be found. */
  command?: string;
  keywords: readonly string[];
};

export type AccountGroupId = 'you' | 'signIn' | 'notifications' | 'data';

type AccountGroup = {
  id: AccountGroupId;
  name: string;
  /** Under /account, as its tab; empty for You, which is /account itself. */
  path: string;
  sections: readonly AccountSection[];
};

export const ACCOUNT_GROUPS: readonly AccountGroup[] = [
  {
    id: 'you',
    name: 'You',
    path: '',
    sections: [
      {
        id: 'profile',
        title: 'Profile',
        keywords: ['name', 'username', 'email', 'change email address'],
      },
      { id: 'picture', title: 'Profile picture', keywords: ['avatar', 'photo'] },
      {
        id: 'status',
        title: 'Status',
        command: 'Set a status',
        keywords: ['away', 'busy', 'in a meeting', 'emoji'],
      },
      {
        id: 'saved-replies',
        title: 'Saved replies',
        keywords: ['snippets', 'canned', 'templates'],
      },
      { id: 'local-time', title: 'Local time', keywords: ['time zone', 'clock'] },
      { id: 'language', title: 'Language', keywords: ['locale', 'translation'] },
      {
        id: 'appearance',
        title: 'Appearance',
        command: 'Change the theme, text size or contrast',
        keywords: [
          'theme',
          'dark mode',
          'light mode',
          'text size',
          'font size',
          'bigger text',
          'contrast',
          'accessibility',
        ],
      },
      { id: 'phone-tabs', title: 'Phone tabs', keywords: ['mobile', 'bottom bar', 'order'] },
      { id: 'time-off', title: 'Time off', keywords: ['holiday', 'leave', 'vacation', 'away'] },
    ],
  },
  {
    id: 'signIn',
    name: 'Sign-in',
    path: 'sign-in',
    sections: [
      { id: 'password', title: 'Password', keywords: ['change password'] },
      { id: 'two-factor', title: 'Two-factor sign-in', keywords: ['2fa', 'authenticator', 'totp'] },
      { id: 'passkeys', title: 'Passkeys', keywords: ['webauthn', 'fingerprint', 'face'] },
      {
        id: 'sign-in-methods',
        title: 'Sign-in methods',
        keywords: ['google', 'github', 'single sign-on', 'sso', 'link', 'unlink'],
      },
      { id: 'sessions', title: 'Active sessions', keywords: ['sign out', 'devices', 'browsers'] },
      {
        id: 'tokens',
        title: 'API tokens',
        keywords: ['personal access token', 'api key', 'bearer'],
      },
      { id: 'history', title: 'Sign-in history', keywords: ['activity', 'trail', 'log'] },
    ],
  },
  {
    id: 'notifications',
    name: 'Notifications',
    path: 'notifications',
    sections: [
      { id: 'notifications', title: 'Notifications', keywords: ['email', 'push', 'watch'] },
      {
        id: 'quiet-hours',
        title: 'Quiet hours',
        command: 'Pause notifications and quiet hours',
        keywords: ['do not disturb', 'dnd', 'mute', 'silence', 'snooze pushes'],
      },
      { id: 'weekly-summary', title: 'Weekly summary', keywords: ['digest', 'email'] },
      { id: 'calendar', title: 'Calendar feed', keywords: ['ical', 'ics', 'subscribe'] },
    ],
  },
  {
    id: 'data',
    name: 'Your data',
    path: 'data',
    sections: [
      {
        id: 'copy',
        title: 'A copy of your account',
        command: 'Download a copy of your account',
        keywords: ['export', 'download', 'data', 'json'],
      },
      { id: 'delete-account', title: 'Delete account', keywords: ['close', 'remove', 'erase'] },
    ],
  },
];

/** A section's title in the message files, by its id. */
export function sectionTitleKey(id: string): MessageKey {
  return `account.section.${id}` as MessageKey;
}

/** The account page's own address; each group's tab is under it. */
export const ACCOUNT_ROOT = '/account';

/** The group a section is in, by the section's id; none for an id that is no section. */
function groupOfSection(id: string): AccountGroup | undefined {
  return ACCOUNT_GROUPS.find((group) => group.sections.some((section) => section.id === id));
}

/** A group's own page: /account for You, /account/<path> for the rest. */
export function accountGroupHref(group: AccountGroup): string {
  return group.path ? `${ACCOUNT_ROOT}/${group.path}` : ACCOUNT_ROOT;
}

/** A link straight to a section, on its group's page. */
export function accountHref(sectionId: string): string {
  const group = groupOfSection(sectionId);
  return `${group ? accountGroupHref(group) : ACCOUNT_ROOT}#${sectionId}`;
}

/**
 * Where an old link lands: `/account#passkeys` was one long page, and an
 * email or bookmark may still say so. The page it is on, if that is not
 * where the reader is; null when they are already there or the id is none.
 */
export function movedSectionHref(pathname: string, hash: string): string | null {
  const id = decodeURIComponent(hash.replace(/^#/, ''));
  const group = groupOfSection(id);
  if (!group || accountGroupHref(group) === pathname) return null;
  return accountHref(id);
}

/** A group's name in the message files, by its id. */
export function groupNameKey(id: string): MessageKey {
  return `account.group.${id}` as MessageKey;
}

export const ACCOUNT_SECTIONS: readonly AccountSection[] = ACCOUNT_GROUPS.flatMap(
  (group) => group.sections,
);

/**
 * The few a visitor's sandbox has on its account page; the rest need an
 * account of its own, so the palette does not offer them there.
 */
const SANDBOX_IDS: ReadonlySet<string> = new Set([
  'picture',
  'local-time',
  'language',
  'appearance',
  'phone-tabs',
  'time-off',
]);

export const SANDBOX_ACCOUNT_SECTIONS: readonly AccountSection[] = ACCOUNT_SECTIONS.filter(
  (section) => SANDBOX_IDS.has(section.id),
);
