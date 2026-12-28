import { REPO } from './repo.ts';

type FooterLink = { label: string; href: string; external?: boolean };
export type FooterGroup = { title: string; links: readonly FooterLink[] };

const PRODUCT: readonly FooterLink[] = [
  { label: 'Overview', href: '/' },
  { label: 'How it works', href: '/how-it-works' },
  { label: 'For course teams', href: '/for-courses' },
  { label: 'What’s new', href: '/whats-new' },
  { label: 'Download the app', href: '/download' },
  { label: 'Try it without an account', href: '/try' },
  { label: 'Status', href: '/status' },
  { label: 'Accessibility', href: '/accessibility' },
  { label: 'Sign in', href: '/login' },
];

/** What someone signed in is offered instead: their own work, not a sandbox or a sign-in. */
const SIGNED_IN: readonly FooterLink[] = [
  ...PRODUCT.filter((link) => link.href !== '/try' && link.href !== '/login'),
  { label: 'Open your workspaces', href: '/workspaces' },
];

const OTHERS: readonly FooterGroup[] = [
  {
    title: 'Source',
    links: [
      { label: 'Repository', href: REPO, external: true },
      {
        label: 'Architecture notes',
        href: `${REPO}/blob/main/docs/ARCHITECTURE.md`,
        external: true,
      },
      { label: 'Roadmap', href: `${REPO}/blob/main/docs/ROADMAP.md`, external: true },
    ],
  },
  {
    title: 'Built with',
    links: [
      { label: 'Bun', href: 'https://bun.sh', external: true },
      { label: 'Postgres', href: 'https://www.postgresql.org', external: true },
      { label: 'Yjs', href: 'https://yjs.dev', external: true },
    ],
  },
];

/**
 * The footer's groups of links. A visitor is offered a sandbox and a way to
 * sign in; someone already signed in, a way back to their workspaces.
 */
export function footerGroups(signedIn: boolean): readonly FooterGroup[] {
  return [{ title: 'Product', links: signedIn ? SIGNED_IN : PRODUCT }, ...OTHERS];
}
