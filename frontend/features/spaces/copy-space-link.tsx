'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { shareLabel } from '../../lib/share-way.ts';
import { useShare } from '../../lib/use-share.ts';

const QUIET =
  'rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A link to a thread, or to one reply in it, which opens the thread
 * scrolled there: shared on a phone, copied elsewhere, as for comments.
 */
export function CopySpaceLink({ href, title }: { href: string; title?: string }) {
  const { way, said, share } = useShare();
  const { locale } = useT();
  return (
    <button
      type="button"
      onClick={() => void share(new URL(href, window.location.origin).href, title)}
      className={QUIET}
    >
      <span aria-live="polite">{shareLabel(said, way, undefined, locale)}</span>
    </button>
  );
}
