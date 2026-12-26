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
import {
  APP_TABS,
  type AppTab,
  badgeText,
  chatWaiting,
  tabAt,
  tabHref,
  tabTap,
} from '../../lib/app-tabs.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { useTabOrder } from '../../lib/tab-order.ts';
import { useFeedNews } from '../../lib/use-feed-news.ts';
import { useInbox } from '../../lib/use-inbox.ts';
import { useUnread } from '../chat/use-reads.ts';
import { useBoardsHold } from './boards-hold.tsx';
import { useChatHold } from './chat-hold.tsx';
import { useSearchHold } from './search-hold.tsx';
import { noteTabMove } from './use-tab-swipe.ts';

/**
 * The phone's tab bar, as an app has one: five screens a thumb can reach,
 * always in the same spot, which a finger can also swipe between
 * (use-tab-swipe.ts). A highlight slides to the screen showing, so the bar
 * keeps track as you move. Search sits at the trailing end, as Apple's
 * guidance has it. Hidden from `md` up, where the rails and the top bar
 * carry the same ways.
 */

const TAB =
  'relative z-10 flex select-none [-webkit-touch-callout:none] min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-[color,transform] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** Each tab's mark, and its name in the reader's language, as the sidebar names the same places. */
const FACES: Record<AppTab, { icon: Icon; label: MessageKey }> = {
  feed: { icon: NewspaperIcon, label: 'nav.feed' },
  boards: { icon: KanbanIcon, label: 'nav.boards' },
  chat: { icon: ChatsCircleIcon, label: 'nav.chat' },
  inbox: { icon: TrayIcon, label: 'nav.inbox' },
  search: { icon: MagnifyingGlassIcon, label: 'nav.search' },
};

function Face({
  tab,
  current,
  badge,
  dot = false,
}: {
  tab: AppTab;
  current: boolean;
  badge: string | null;
  /** Something new, without a count: the feed's posts since you last caught up. */
  dot?: boolean;
}) {
  const { icon: Glyph, label } = FACES[tab];
  const { t } = useT();
  return (
    <>
      <span className="relative">
        {/* Filled when current, as tab bars mark the screen you are on. */}
        <Glyph size={22} weight={current ? 'fill' : 'regular'} aria-hidden="true" />
        {badge ? (
          <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-accent-contrast">
            {badge}
          </span>
        ) : null}
        {!badge && dot ? (
          <span className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-accent ring-2 ring-raised" />
        ) : null}
      </span>
      <span>{t(label)}</span>
      {badge ? <span className="sr-only">, {t('tabs.waiting', { count: badge })}</span> : null}
      {!badge && dot ? <span className="sr-only">, {t('tabs.newPosts')}</span> : null}
    </>
  );
}

/** The highlight behind the current tab, sliding along as the screen changes. */
function Highlight({ at, order }: { at: AppTab | null; order: readonly AppTab[] }) {
  const index = at ? order.indexOf(at) : -1;
  return (
    <span
      aria-hidden="true"
      className="tab-highlight absolute inset-y-1 left-1 rounded-full bg-accent/15"
      style={{
        width: `calc((100% - 0.5rem) / ${APP_TABS.length})`,
        transform: `translateX(${Math.max(index, 0) * 100}%)`,
        opacity: index < 0 ? 0 : 1,
      }}
    />
  );
}

export function AppTabs({ workspaceId }: { workspaceId: string }) {
  const pathname = usePathname();
  const current = tabAt(pathname, workspaceId);
  const order = useTabOrder();
  const inbox = useInbox();
  const unread = useUnread(workspaceId);
  const feedNews = useFeedNews(workspaceId);
  const boards = useBoardsHold(workspaceId);
  const rooms = useChatHold(workspaceId);
  const searches = useSearchHold(workspaceId);
  const { t } = useT();
  const holds: Partial<Record<AppTab, typeof boards>> = { boards, chat: rooms, search: searches };
  const badges: Partial<Record<AppTab, string | null>> = {
    chat: badgeText(chatWaiting(unread)),
    inbox: badgeText(inbox.data?.unreadCount ?? 0),
  };

  return (
    <nav
      aria-label={t('tabs.sections')}
      data-print-hide=""
      className="app-tabs shrink-0 bg-surface px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
    >
      <div className="relative flex items-stretch rounded-full border border-line bg-raised/85 p-1 shadow-lg shadow-black/20 backdrop-blur-xl">
        <Highlight at={current} order={order} />
        {order.map((tab) => {
          const here = current === tab;
          // Boards, Chat and Search, held, list boards, rooms or recent searches: a
          // touch shortcut only, so no menu is announced; each screen reaches the same places.
          const held = holds[tab] ?? null;
          return (
            <Link
              key={tab}
              href={tabHref(tab, workspaceId)}
              ref={held?.opener}
              {...held?.handlers}
              onClick={(event) => {
                if (held?.swallowed()) return event.preventDefault();
                held?.close();
                tapTab(event, tabTap(pathname, tab, workspaceId), () => noteTabMove(current, tab));
              }}
              aria-current={here ? 'page' : undefined}
              className={`${TAB} ${here ? 'text-content' : 'text-muted hover:text-content'}`}
            >
              <Face
                tab={tab}
                current={here}
                badge={badges[tab] ?? null}
                dot={tab === 'feed' && feedNews && !here}
              />
            </Link>
          );
        })}
      </div>
      {boards.menu}
      {rooms.menu}
      {searches.menu}
    </nav>
  );
}

/** A tab tapped: off to its screen, or, where you already are, back to the top (and Search's box). */
function tapTab(event: { preventDefault: () => void }, tap: 'go' | 'top' | 'find', go: () => void) {
  if (tap === 'go') return go();
  event.preventDefault();
  backToTop();
  if (tap === 'find') toSearchBox();
}

/** The screen showing, scrolled back to its top: gliding there, unless asked to keep still. */
function backToTop() {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById('main')?.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
}

/** Search's box, focused and its words picked, so the next search replaces them. */
function toSearchBox() {
  const box = document.querySelector<HTMLInputElement>('#main input[type="search"]');
  box?.focus({ preventScroll: true });
  box?.select();
}
