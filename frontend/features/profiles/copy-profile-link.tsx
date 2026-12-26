'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { personHref } from '../../lib/links.ts';
import { shareLabel } from '../../lib/share-way.ts';
import { useShare } from '../../lib/use-share.ts';

/**
 * This profile's address, to point a teammate at someone: the phone's share
 * sheet on a phone, copied elsewhere. It opens only for members of the
 * workspace, as the profile itself does.
 */
export function CopyProfileLink({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const { t, locale } = useT();
  const { way, said, share } = useShare();
  return (
    <button
      type="button"
      onClick={() => void share(`${window.location.origin}${personHref(workspaceId, userId)}`)}
      className="mb-1 rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-content shadow-card transition-[border-color,transform] hover:border-muted/50 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">{shareLabel(said, way, t('profile.linkCopied'), locale)}</span>
    </button>
  );
}
