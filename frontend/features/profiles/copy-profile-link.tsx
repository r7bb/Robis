'use client';

import { personHref } from '../../lib/links.ts';
import { useShare } from '../../lib/use-share.ts';

/**
 * This profile's address, to point a teammate at someone: the phone's share
 * sheet on a phone, copied elsewhere. It opens only for members of the
 * workspace, as the profile itself does.
 */
export function CopyProfileLink({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const { way, said, share } = useShare();
  const idle = way === 'share' ? 'Share' : 'Copy link';
  return (
    <button
      type="button"
      onClick={() => void share(`${window.location.origin}${personHref(workspaceId, userId)}`)}
      className="mb-1 rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-content shadow-card transition-[border-color,transform] hover:border-muted/50 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">
        {said === 'copied' ? 'Link copied' : said === 'failed' ? 'Could not copy' : idle}
      </span>
    </button>
  );
}
