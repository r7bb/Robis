'use client';

import type { Icon } from '@phosphor-icons/react';
import { UNREAD_SHOWN_MAX } from '@robis/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { keyshortcutFor } from '../../lib/go-to-keys.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { isAt, type SidebarLink } from '../../lib/sidebar-nav.ts';

/**
 * A link row in the rail, as the main pages and the folding groups draw
 * theirs: a finger's height in the phone's drawer, the rail's own height
 * from `md` up.
 */
export const RAIL_ROW =
  'flex h-11 md:h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-[0.8125rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * The page you are on is marked by weight and a faint wash, not the
 * accent, which is kept for what asks for action.
 */
export const rowTone = (active: boolean) =>
  active
    ? 'bg-content/[0.06] font-medium text-content'
    : 'text-muted hover:bg-raised hover:text-content';

/** A mark in the rail at rest: a step back from its words, full again on hover or focus. */
const RAIL_MARK_REST = 'opacity-70 group-hover:opacity-100 group-focus-visible:opacity-100';

/** The size every mark in the rail is drawn at, so the main pages line up. */
const MARK_PX = 16;

function WaitingCount({ count }: { count: number }) {
  const { t } = useT();
  if (count <= 0) return null;
  return (
    <span className="shrink-0 rounded-full bg-accent px-1.5 text-[0.6875rem] font-medium tabular-nums text-accent-contrast">
      {Math.min(count, UNREAD_SHOWN_MAX)}
      <span className="sr-only"> {t('inbox.unread')}</span>
    </span>
  );
}

/** Something new without a count, such as posts on the feed since you last caught up. */
function NewDot() {
  const { t } = useT();
  return (
    <span className="shrink-0">
      <span aria-hidden="true" className="block size-2 rounded-full bg-accent" />
      <span className="sr-only">, {t('tabs.newPosts')}</span>
    </span>
  );
}

/**
 * One page in the rail, with its G key where it has one. A main page has
 * a mark before its name; a count of what waits there, or a dot for
 * something new, sits at the end and makes the name bold.
 */
export function RailLink({
  workspaceId,
  link,
  mark: Mark,
  waiting = 0,
  news = false,
}: {
  workspaceId: string;
  link: SidebarLink;
  mark?: Icon;
  waiting?: number;
  news?: boolean;
}) {
  const pathname = usePathname();
  const { t } = useT();
  const href = `/workspaces/${workspaceId}/${link.path}`;
  const keys = keyshortcutFor(link.path);
  const here = isAt(pathname, href);
  // On the page itself, what is new there is already in front of you.
  const dot = news && waiting <= 0 && !here;
  return (
    <li>
      <Link
        href={href}
        aria-current={pathname === href ? 'page' : undefined}
        aria-keyshortcuts={keys}
        title={keys ? `G ${t('keys.then')} ${keys.slice(2).toUpperCase()}` : undefined}
        className={`group ${RAIL_ROW} ${rowTone(here)}`}
      >
        {/* Marks sit back, but for the page you are on or the row under the pointer. */}
        {Mark ? (
          <Mark
            size={MARK_PX}
            aria-hidden="true"
            className={`shrink-0 transition-opacity ${here ? '' : RAIL_MARK_REST}`}
          />
        ) : null}
        <span
          className={`min-w-0 flex-1 truncate ${waiting > 0 || dot ? 'font-medium text-content' : ''}`}
        >
          {t(link.label)}
        </span>
        <WaitingCount count={waiting} />
        {dot ? <NewDot /> : null}
      </Link>
    </li>
  );
}
