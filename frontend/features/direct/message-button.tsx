'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { directWithHref } from '../../lib/links.ts';
import { mayMessage } from './direct-model.ts';

const MEDIUM =
  'rounded-md border border-line bg-raised px-3 py-1.5 text-sm font-medium text-content shadow-card transition-[border-color,transform] hover:border-muted/50 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
// Follow's quiet pill, so the two read as a pair in a row.
const SMALL =
  'rounded-full border border-line px-2.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * Message, on someone else's profile or their row on People: New message
 * with them picked, which still says who can read it before anything is
 * sent. Shown only where the workspace has direct messages on and you may
 * start one.
 */
export function MessageButton({
  workspaceId,
  userId,
  name,
  kind,
  size = 'md',
}: {
  workspaceId: string;
  userId: string;
  name: string;
  kind: 'human' | 'agent';
  /** `sm` sits in a list row beside Follow; `md` on a profile. */
  size?: 'sm' | 'md';
}) {
  // The same query the sidebar and the page frame read, so it is fetched once.
  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => call(contracts['workspaces.get'], { params: { workspaceId } }),
  });
  const shown = mayMessage({
    enabled: workspace.data?.workspace.directMessagesEnabled ?? false,
    role: workspace.data?.workspace.role,
    mine: false,
    kind,
  });
  if (!shown) return null;
  return (
    <Link
      href={directWithHref(workspaceId, userId)}
      aria-label={`Message ${name}`}
      className={size === 'sm' ? SMALL : MEDIUM}
    >
      Message
    </Link>
  );
}
