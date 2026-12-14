'use client';

import {
  ChatsCircleIcon,
  type Icon,
  KanbanIcon,
  MagnifyingGlassIcon,
  NewspaperIcon,
  TrayIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type AppTab, badgeText, chatWaiting, tabAt } from '../../lib/app-tabs.ts';
import { INBOX_STATE, INBOX_TOGGLE_ATTR, toggleInbox } from '../../lib/inbox-toggle.ts';
import { useInbox } from '../../lib/use-inbox.ts';
import { useUnread } from '../chat/use-reads.ts';

/**
 * The phone's tab bar, as an app has one: five places a thumb can reach,
 * always in the same spot, with the page between it and the top bar the
 * only thing that scrolls. Search sits at the trailing end, as Apple's
 * guidance has it; Chat and Inbox open over the page. Hidden from `md` up,
 * where the rails and the top bar carry the same ways.
 */

const TAB =
  'relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-[color,background-color,transform] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const tone = (current: boolean) =>
  current ? 'bg-accent/15 text-content' : 'text-muted hover:text-content';

function Face({
  icon: Glyph,
  label,
  current,
  badge,
}: {
  icon: Icon;
  label: string;
  current: boolean;
  badge: string | null;
}) {
  return (
    <>
      <span className="relative">
        {/* Filled when current, as tab bars mark the page you are on. */}
        <Glyph size={22} weight={current ? 'fill' : 'regular'} aria-hidden="true" />
        {badge ? (
          <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-accent-contrast">
            {badge}
          </span>
        ) : null}
      </span>
      <span>{label}</span>
      {badge ? <span className="sr-only">, {badge} waiting</span> : null}
    </>
  );
}

function PageTab({
  href,
  tab,
  current,
  icon,
  label,
}: {
  href: string;
  tab: AppTab;
  current: AppTab | null;
  icon: Icon;
  label: string;
}) {
  const here = current === tab;
  return (
    <Link href={href} aria-current={here ? 'page' : undefined} className={`${TAB} ${tone(here)}`}>
      <Face icon={icon} label={label} current={here} badge={null} />
    </Link>
  );
}

function ActionTab({
  onPress,
  open,
  icon,
  label,
  badge,
  extra,
}: {
  onPress: () => void;
  /** Whether what it opens is open, when the bar knows. */
  open?: boolean;
  icon: Icon;
  label: string;
  badge: string | null;
  extra?: Record<string, string>;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-expanded={open}
      className={`${TAB} ${tone(open === true)}`}
      {...extra}
    >
      <Face icon={icon} label={label} current={open === true} badge={badge} />
    </button>
  );
}

/** Whether the bell's inbox is open, as the bell announces it. */
function useInboxOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const heard = (event: Event) => setOpen((event as CustomEvent<boolean>).detail === true);
    window.addEventListener(INBOX_STATE, heard);
    return () => window.removeEventListener(INBOX_STATE, heard);
  }, []);
  return open;
}

export function AppTabs({
  workspaceId,
  chatOpen,
  onToggleChat,
}: {
  workspaceId: string;
  chatOpen: boolean;
  onToggleChat: () => void;
}) {
  const pathname = usePathname();
  const current = tabAt(pathname, workspaceId);
  const root = `/workspaces/${workspaceId}`;
  const inbox = useInbox();
  const unread = useUnread(workspaceId);
  const inboxOpen = useInboxOpen();

  return (
    <nav
      aria-label="Sections"
      data-print-hide=""
      className="app-tabs shrink-0 bg-surface px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
    >
      <div className="flex items-stretch gap-1 rounded-full border border-line bg-raised/85 p-1 shadow-lg shadow-black/20 backdrop-blur-xl">
        <PageTab
          href={`${root}/feed`}
          tab="feed"
          current={current}
          icon={NewspaperIcon}
          label="Feed"
        />
        <PageTab href={root} tab="boards" current={current} icon={KanbanIcon} label="Boards" />
        <ActionTab
          onPress={onToggleChat}
          open={chatOpen}
          icon={ChatsCircleIcon}
          label="Chat"
          badge={badgeText(chatWaiting(unread))}
        />
        <ActionTab
          onPress={toggleInbox}
          open={inboxOpen}
          icon={TrayIcon}
          label="Inbox"
          badge={badgeText(inbox.data?.unreadCount ?? 0)}
          extra={{ [INBOX_TOGGLE_ATTR]: '' }}
        />
        <PageTab
          href={`${root}/search`}
          tab="search"
          current={current}
          icon={MagnifyingGlassIcon}
          label="Search"
        />
      </div>
    </nav>
  );
}
