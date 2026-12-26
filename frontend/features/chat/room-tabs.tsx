'use client';

import { PushPinSimpleIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import {
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { call } from '../../lib/api.ts';
import { formatClock } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { chatDraftBox } from '../../lib/kept-draft.ts';
import { usePinnedRooms } from '../../lib/pinned-rooms.ts';
import { edgeFade } from '../../lib/scroll-edges.ts';
import { useBumpOnRise } from '../../lib/use-bump-on-rise.ts';
import { useKeptDraftBoxes } from '../../lib/use-kept-draft.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useScrollEdges } from '../../lib/use-scroll-edges.ts';
import { roomChoices } from './room-choices.ts';
import { AllRooms, NewRoom } from './room-tab-tools.tsx';
import { HOME_ROOM, heldOrder, previewOf, type RoomTab, roomTabs, tabOrder } from './room-tabs.ts';
import type { ChannelSummary } from './types.ts';

/** How long a pointer rests on a tab before its preview opens, so passing over does nothing. */
const PREVIEW_DELAY_MS = 350;

type Peek = { tab: RoomTab; drafted: boolean; left: number; top: number };

/**
 * Every room once, as tabs along the top of the chat: #general first, then
 * pinned rooms, then those with news in colour with their count. A bar
 * slides under the open one; resting on a tab previews its last message.
 * Left and Right move along them; a right click or Shift-F10 opens a
 * room's menu (open, mark read, mute, pin, copy link); + makes a room.
 */
export function RoomTabs({
  workspaceId,
  rooms,
  unread,
  muted,
  openId,
  onSelect,
  canCreate,
  creating,
  createError,
  onCreate,
  onMarkRead,
  onMute,
  linkOf,
  heldByKeys = null,
}: {
  workspaceId: string;
  rooms: readonly ChannelSummary[];
  unread: ReadonlyMap<string, number>;
  muted: ReadonlySet<string>;
  openId: string | null;
  onSelect: (id: string) => void;
  canCreate: boolean;
  creating: boolean;
  createError: string | null;
  onCreate: (name: string) => Promise<unknown>;
  onMarkRead: (channelIds: string[]) => void;
  onMute: (channelId: string, mute: boolean) => void;
  linkOf: (channelId: string) => string;
  /** The order kept while the rooms are stepped through by keyboard, so none jumps mid-way. */
  heldByKeys?: readonly string[] | null;
}) {
  const { pinned, toggle } = usePinnedRooms(workspaceId);
  const { t, locale } = useT();
  const strip = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<readonly string[] | null>(null);
  const [menu, setMenu] = useState<{ at: MenuPoint; id: string } | null>(null);
  const [peek, setPeek] = useState<Peek | null>(null);
  const waitToPeek = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drafts = useKeptDraftBoxes(rooms.map((room) => chatDraftBox(room.id)));

  const ordered = tabOrder(roomTabs(rooms, unread, muted, openId, pinned, locale), pinned);
  const tabs = heldOrder(ordered, held ?? heldByKeys);
  const hold = () => setHeld((was) => was ?? ordered.map((tab) => tab.id));
  const letGo = (event: { currentTarget: HTMLElement; relatedTarget: EventTarget | null }) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    if (event.currentTarget.matches(':hover')) return;
    setHeld(null);
  };
  const edges = useScrollEdges(strip, tabs.map((tab) => tab.label).join('|'));
  const bar = useOpenBar(strip, openId, tabs.map((tab) => tab.id).join());

  const stopPeek = () => {
    if (waitToPeek.current) clearTimeout(waitToPeek.current);
    setPeek(null);
  };
  useEffect(
    () => () => {
      if (waitToPeek.current) clearTimeout(waitToPeek.current);
    },
    [],
  );
  const startPeek = (element: HTMLElement, tab: RoomTab, drafted: boolean, now = false) => {
    if (waitToPeek.current) clearTimeout(waitToPeek.current);
    const open = () => {
      const box = element.getBoundingClientRect();
      setPeek({ tab, drafted, left: box.left, top: box.bottom + 8 });
    };
    if (now) open();
    else waitToPeek.current = setTimeout(open, PREVIEW_DELAY_MS);
  };

  const menuTab = tabs.find((tab) => tab.id === menu?.id);
  const choices = menuTab
    ? tabMenuChoices(menuTab, { onSelect, onMarkRead, onMute, onPin: toggle, linkOf }, locale)
    : [];

  const onKey = (event: KeyboardEvent<HTMLButtonElement>, tab: RoomTab) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      setMenu({ at: { x: box.left, y: box.bottom }, id: tab.id });
      return;
    }
    const buttons = [...(strip.current?.querySelectorAll<HTMLElement>('[data-room-tab]') ?? [])];
    const to = stepTo(event.key, buttons.indexOf(event.currentTarget), buttons.length);
    if (to === null) return;
    event.preventDefault();
    buttons[to]?.focus();
  };

  return (
    <nav
      aria-label={t('chat.rooms')}
      onPointerEnter={hold}
      onPointerLeave={letGo}
      onFocus={hold}
      onBlur={letGo}
      className="relative flex h-full min-w-0 flex-1 items-stretch"
    >
      <ul
        ref={strip}
        onScroll={() => {
          stopPeek();
          edges.measure();
        }}
        className="room-tabs relative flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto overscroll-x-contain"
        style={fadeFor(edges)}
      >
        {tabs.map((tab) => {
          const drafted = !tab.here && drafts.has(chatDraftBox(tab.id));
          return (
            <li key={tab.id} className="shrink-0">
              <TabButton
                tab={tab}
                drafted={drafted}
                onPick={() => {
                  stopPeek();
                  onSelect(tab.id);
                }}
                onMenu={(event) => {
                  if (event.shiftKey) return;
                  event.preventDefault();
                  stopPeek();
                  setMenu({ at: { x: event.clientX, y: event.clientY }, id: tab.id });
                }}
                onKey={(event) => onKey(event, tab)}
                onRest={(element) => startPeek(element, tab, drafted)}
                onFocusTab={(element) => startPeek(element, tab, drafted, true)}
                onAway={stopPeek}
              />
            </li>
          );
        })}
        {bar ? (
          <li
            aria-hidden="true"
            // One pixel wide, stretched from its left edge: only transform
            // moves, so the slide never lays the row out again.
            className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-px origin-left bg-accent transition-transform duration-[var(--quick)] ease-[var(--ease)] motion-reduce:transition-none"
            style={{ transform: `translateX(${bar.left}px) scaleX(${bar.width})` }}
          />
        ) : null}
      </ul>
      {edges.left || edges.right ? <AllRooms tabs={tabs} onSelect={onSelect} /> : null}
      {canCreate ? (
        <NewRoom creating={creating} createError={createError} onCreate={onCreate} />
      ) : null}
      {peek ? <RoomPreview workspaceId={workspaceId} peek={peek} /> : null}
      <ActionMenu
        at={menu?.at ?? null}
        actions={choices}
        label={t('chat.roomActions')}
        onClose={() => setMenu(null)}
      />
    </nav>
  );
}

/** What a room's own menu offers, in the tabs and in the list of rooms alike. */
export function tabMenuChoices(
  tab: RoomTab,
  acts: {
    onSelect: (id: string) => void;
    onMarkRead: (channelIds: string[]) => void;
    onMute: (channelId: string, mute: boolean) => void;
    onPin: (channelId: string) => void;
    linkOf: (channelId: string) => string;
  },
  locale: Locale = 'en',
) {
  return roomChoices(
    tab,
    {
      open: () => acts.onSelect(tab.id),
      markRead: () => acts.onMarkRead([tab.id]),
      mute: (on) => acts.onMute(tab.id, on),
      pin: tab.name === HOME_ROOM ? null : () => acts.onPin(tab.id),
      copyLink:
        typeof navigator !== 'undefined' && navigator.clipboard
          ? () =>
              navigator.clipboard.writeText(
                new URL(acts.linkOf(tab.id), window.location.origin).href,
              )
          : null,
    },
    locale,
  );
}

/** Where Left, Right, Home and End move the focus along the tabs; null for other keys. */
function stepTo(key: string, at: number, count: number): number | null {
  if (count === 0 || at < 0) return null;
  if (key === 'ArrowRight') return Math.min(at + 1, count - 1);
  if (key === 'ArrowLeft') return Math.max(at - 1, 0);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** The strip's mask: its edges with more beyond them faded. */
function fadeFor(edges: { left: boolean; right: boolean }) {
  const mask = edgeFade(edges);
  return mask === 'none' ? undefined : { maskImage: mask, WebkitMaskImage: mask };
}

/**
 * Where the bar under the open tab sits, measured from the tab itself, and
 * the open tab scrolled into view; again whenever the tabs or room change.
 */
function useOpenBar(
  strip: React.RefObject<HTMLUListElement | null>,
  openId: string | null,
  order: string,
) {
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const box = strip.current;
    const here = box?.querySelector<HTMLElement>(`[data-room-tab="${openId}"]`);
    if (!box || !here || !order) {
      setBar(null);
      return;
    }
    const inset = 8;
    setBar({ left: here.offsetLeft + inset, width: Math.max(here.offsetWidth - inset * 2, 8) });
    if (here.offsetLeft < box.scrollLeft) box.scrollLeft = here.offsetLeft;
    else if (here.offsetLeft + here.offsetWidth > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = here.offsetLeft + here.offsetWidth - box.clientWidth;
    }
  }, [strip, openId, order]);
  return bar;
}

export function Badge({ tab }: { tab: RoomTab }) {
  const bump = useBumpOnRise(tab.waiting);
  if (!tab.badge) return null;
  return (
    <span
      aria-hidden="true"
      data-bump={bump.on ? 'true' : undefined}
      onAnimationEnd={bump.done}
      className="count-bump min-w-[1.125rem] rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-accent-contrast"
    >
      {tab.badge}
    </span>
  );
}

/** What a screen reader hears after a tab's name: its state, as the marks and colour show it. */
function heardAfterName(tab: RoomTab, drafted: boolean, draft: string) {
  const rest = tab.label.slice(`#${tab.name}`.length);
  return drafted ? `${rest}, ${draft}` : rest;
}

function TabButton({
  tab,
  drafted,
  onPick,
  onMenu,
  onKey,
  onRest,
  onFocusTab,
  onAway,
}: {
  tab: RoomTab;
  drafted: boolean;
  onPick: () => void;
  onMenu: (event: MouseEvent<HTMLButtonElement>) => void;
  onKey: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onRest: (element: HTMLElement) => void;
  onFocusTab: (element: HTMLElement) => void;
  onAway: () => void;
}) {
  const { t } = useT();
  // Colour is for news alone; the open room is told by its ink and the bar under it.
  const ink =
    tab.waiting > 0
      ? 'bg-accent/15 font-semibold text-accent-soft hover:bg-accent/20'
      : tab.here
        ? 'font-semibold text-content'
        : tab.muted
          ? 'text-faint hover:bg-content/5 hover:text-muted'
          : 'text-muted hover:bg-content/5 hover:text-content';
  return (
    <button
      type="button"
      data-room-tab={tab.id}
      aria-current={tab.here ? 'true' : undefined}
      onClick={onPick}
      onContextMenu={onMenu}
      onKeyDown={onKey}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') onRest(event.currentTarget);
      }}
      onPointerLeave={onAway}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) onFocusTab(event.currentTarget);
      }}
      onBlur={onAway}
      className={`my-1.5 flex h-8 items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft ${ink}`}
    >
      <span className={tab.waiting > 0 ? 'opacity-70' : 'text-faint'}>#</span>
      {tab.name}
      {/* The name is read from the words shown; what the colour and marks say follows, unseen. */}
      <span className="sr-only">{heardAfterName(tab, drafted, t('chat.tab.draft'))}</span>
      {drafted ? (
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent-soft" />
      ) : null}
      {tab.pinned ? (
        <PushPinSimpleIcon aria-hidden="true" size={11} className="text-faint" />
      ) : null}
      <Badge tab={tab} />
    </button>
  );
}

/**
 * The newest message in a room, kept fresh by chat's own events: read when
 * a tab's preview opens, and for each row in the list of rooms.
 */
export function useLatestMessage(workspaceId: string, channelId: string) {
  return useQuery({
    queryKey: ['messages', workspaceId, channelId, 'latest'],
    queryFn: () =>
      call(contracts['messages.list'], {
        params: { workspaceId, channelId },
        query: { limit: 1 },
      }),
    staleTime: 30_000,
  });
}

/** A room's preview under its tab: name, what waits there, its topic and its last message. */
function RoomPreview({ workspaceId, peek }: { workspaceId: string; peek: Peek }) {
  const latest = useLatestMessage(workspaceId, peek.tab.id);
  const last = latest.data?.messages[0] ?? null;
  const myId = useMyId();
  const { t, locale } = useT();
  const facts = peek.drafted ? [...peek.tab.facts, t('chat.fact.draft')] : peek.tab.facts;
  const left = Math.min(peek.left, (typeof window === 'undefined' ? 0 : window.innerWidth) - 296);
  return (
    <div
      role="tooltip"
      className="pop-in pointer-events-none fixed z-50 w-72 rounded-xl border border-line bg-raised p-3 text-xs text-content shadow-pop"
      style={{ left: Math.max(left, 8), top: peek.top }}
    >
      <p className="flex items-baseline gap-2">
        <span className="truncate text-sm font-semibold">
          <span aria-hidden="true" className="mr-0.5 text-faint">
            #
          </span>
          {peek.tab.name}
        </span>
        {facts.length > 0 ? (
          <span
            className={`shrink-0 ${peek.tab.waiting > 0 ? 'font-medium text-accent-soft' : 'text-muted'}`}
          >
            {facts.join(', ')}
          </span>
        ) : null}
      </p>
      {peek.tab.topic ? <p className="mt-0.5 line-clamp-1 text-faint">{peek.tab.topic}</p> : null}
      <div className="mt-2 rounded-lg bg-surface/70 px-2.5 py-2">
        {last ? (
          <>
            <p className="line-clamp-2 text-[13px] leading-snug text-content">
              {previewOf(last, myId, locale)}
            </p>
            <p className="mt-1 tabular-nums text-faint">{formatClock(new Date(last.createdAt))}</p>
          </>
        ) : latest.isPending ? (
          <p className="h-[2.6rem] rounded bg-content/5 motion-safe:animate-pulse">
            <span className="sr-only">{t('chat.loading')}</span>
          </p>
        ) : (
          <p className="text-faint">{t('chat.noMessagesYet')}</p>
        )}
      </div>
    </div>
  );
}
