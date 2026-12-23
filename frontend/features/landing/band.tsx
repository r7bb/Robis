/**
 * The shared pieces of the public pages: the two button styles.
 *
 * The centred bands on alternating greys that used to live here are gone:
 * How it works now uses the landing page's chapters (`chapter.tsx`), so the
 * two pages cannot drift apart.
 */

export const FILLED =
  'inline-flex items-center justify-center rounded-full border border-transparent bg-accent px-7 py-3 text-base font-medium text-accent-contrast transition-[background-color,transform] duration-[var(--quick)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-4 focus-visible:ring-offset-surface active:scale-[0.98]';

export const OUTLINED =
  'inline-flex items-center justify-center rounded-full border border-accent-soft/50 px-7 py-3 text-base font-medium text-accent-soft transition-[background-color,border-color,transform] duration-[var(--quick)] ease-[var(--ease)] hover:border-accent-soft hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-4 focus-visible:ring-offset-surface active:scale-[0.98]';
