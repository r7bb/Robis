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
import {
  APP_TABS,
  type AppTab,
  badgeText,
  chatWaiting,
  TAB_NAMES,
  tabAt,
  tabHref,
  tabTap,
} from '../../lib/app-tabs.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { JITTER_PX, NEAR_TOP_PX, nextCompact } from '../../lib/tab-compact.ts';
import { useTabOrder } from '../../lib/tab-order.ts';
import { useFeedNews } from '../../lib/use-feed-news.ts';
import { useInbox } from '../../lib/use-inbox.ts';
import { useUnread } from '../chat/use-reads.ts';
import { useBoardsHold } from './boards-hold.tsx';
import { useChatHold } from './chat-hold.tsx';
import { useFeedHold, useInboxHold } from './places-hold.tsx';
import { useSearchHold } from './search-hold.tsx';
import { noteTabMove } from './use-tab-swipe.ts';

/**
 * The phone's tab bar, as an app has one: five screens a thumb can reach,
 * always in the same spot, which a finger can also swipe between
 * (use-tab-swipe.ts). A highlight slides to the screen showing, so the bar
 * keeps track as you move. Search sits at the trailing end, as Apple's
 * guidance has it. Hidden from `md` up, where the rails and the top bar
 * carry the same ways.
 *
 * It floats as a pill, tightens to its marks while you read down a screen
 * and opens out again as you head back up (tab-compact.ts); a tab's mark
 * gives one small pop as it becomes the screen you are on, and a held
 * tab's menu grows out of it (globals.css).
 */

const TAB =
  'relative z-10 flex select-none [-webkit-touch-callout:none] min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[0.625rem] font-medium transition-[color,transform] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** Each tab's mark; its name, in the reader's language, is `TAB_NAMES`. */
const ICONS: Record<AppTab, Icon> = {
  feed: NewspaperIcon,
  boards: KanbanIcon,
  chat: ChatsCircleIcon,
  inbox: TrayIcon,
  search: MagnifyingGlassIcon,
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
  const Glyph = ICONS[tab];
  const { t, plural } = useT();
  return (
    <>
      <span className="relative">
        {/* Filled when current, as tab bars mark the screen you are on. */}
        <Glyph
          size={22}
          weight={current ? 'fill' : 'regular'}
          aria-hidden="true"
          className="tab-icon"
        />
        {badge ? (
          <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-[0.625rem] font-semibold leading-4 text-accent-contrast">
            {badge}
          </span>
        ) : null}
        {!badge && dot ? (
          <span className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-accent ring-2 ring-raised" />
        ) : null}
      </span>
      <span className="tab-label">{t(TAB_NAMES[tab])}</span>
      {badge ? (
        <span className="sr-only">
          , {/* The form follows the number; 99+ is said as written. */}
          {plural('tabs.waiting', Number.parseInt(badge, 10), { count: badge })}
        </span>
      ) : null}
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
  const feedPlaces = useFeedHold(workspaceId);
  const inboxPlaces = useInboxHold(workspaceId);
  const compact = useCompactOnScroll(pathname);
  const { t } = useT();
  const holds: Partial<Record<AppTab, typeof boards>> = {
    feed: feedPlaces,
    boards,
    chat: rooms,
    inbox: inboxPlaces,
    search: searches,
  };
  const badges: Partial<Record<AppTab, string | null>> = {
    chat: badgeText(chatWaiting(unread)),
    inbox: badgeText(inbox.data?.unreadCount ?? 0),
  };

  return (
    <nav
      aria-label={t('tabs.sections')}
      data-print-hide=""
      data-compact={compact ? '' : undefined}
      data-push=""
      className="app-tabs shrink-0 bg-surface px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
    >
      <div className="relative flex items-stretch rounded-full border border-line bg-raised/85 p-1 shadow-lg shadow-black/20 backdrop-blur-xl">
        <Highlight at={current} order={order} />
        {order.map((tab) => {
          const here = current === tab;
          // Each tab, held, lists places beside it (boards, rooms, recent searches and so on):
          // a touch shortcut only, so no menu is announced; the drawer reaches the same places.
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
      {feedPlaces.menu}
      {boards.menu}
      {rooms.menu}
      {inboxPlaces.menu}
      {searches.menu}
    </nav>
  );
}

/**
 * Whether the bar is compact: read from the screen's scroll, at most once
 * a frame, and full size again on each new screen.
 */
function useCompactOnScroll(pathname: string): boolean {
  const [compact, setCompact] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: starts afresh on each new screen
  useEffect(() => {
    setCompact(false);
    const main = document.getElementById('main');
    if (!main) return;
    if (!window.matchMedia('(max-width: 767px)').matches) return;
    let last = main.scrollTop;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const now = main.scrollTop;
        // A slow read adds up: the mark moves only once the screen has gone far enough.
        if (Math.abs(now - last) < JITTER_PX && now > NEAR_TOP_PX) return;
        setCompact((was) => nextCompact(was, last, now));
        last = now;
      });
    };
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      main.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(frame);
    };
  }, [pathname]);
  return compact;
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
