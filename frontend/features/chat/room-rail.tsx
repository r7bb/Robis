'use client';

import { BellSlashIcon, PushPinSimpleIcon } from '@phosphor-icons/react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { chatDraftBox } from '../../lib/kept-draft.ts';
import { usePinnedRooms } from '../../lib/pinned-rooms.ts';
import { formatDaySeparator, formatTime, isSameDay } from '../../lib/time.ts';
import { useKeptDraftBoxes } from '../../lib/use-kept-draft.ts';
import { useMyId } from '../../lib/use-people.ts';
import { NewRoom } from './room-tab-tools.tsx';
import { previewOf, type RoomTab, roomsMatching, roomTabs, tabOrder } from './room-tabs.ts';
import { Badge, tabMenuChoices, useLatestMessage } from './room-tabs.tsx';
import type { ChannelSummary } from './types.ts';

/**
 * Every room down the left of a wide Chat page, as chat apps on the web
 * list their conversations: each row a room's name, its newest message
 * and when it came, and what waits there. In the same order as the tabs
 * (#general, pinned, waiting, quiet, muted). Up and Down move along them;
 * a right click or Shift-F10 opens a room's menu; + makes a room. Hidden
 * below the wide breakpoint, where the tabs do this.
 */
export function RoomRail({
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
}) {
  const { pinned, toggle } = usePinnedRooms(workspaceId);
  const { t, locale } = useT();
  const list = useRef<HTMLUListElement>(null);
  const [menu, setMenu] = useState<{ at: MenuPoint; id: string } | null>(null);
  const drafts = useKeptDraftBoxes(rooms.map((room) => chatDraftBox(room.id)));
  const [find, setFind] = useState('');
  const all = tabOrder(roomTabs(rooms, unread, muted, openId, pinned, locale), pinned);
  const tabs = roomsMatching(all, find);
  const rowsShown = () => [
    ...(list.current?.querySelectorAll<HTMLElement>('[data-room-row]') ?? []),
  ];
  const pick = (id: string) => {
    setFind('');
    onSelect(id);
  };
  const menuTab = tabs.find((tab) => tab.id === menu?.id);
  const choices = menuTab
    ? tabMenuChoices(menuTab, { onSelect, onMarkRead, onMute, onPin: toggle, linkOf }, locale)
    : [];

  const onKey = (event: KeyboardEvent<HTMLButtonElement>, tab: RoomTab) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      setMenu({ at: { x: box.left + 16, y: box.bottom }, id: tab.id });
      return;
    }
    const rows = rowsShown();
    const to = stepAlong(event.key, rows.indexOf(event.currentTarget), rows.length);
    if (to === null) return;
    event.preventDefault();
    rows[to]?.focus();
  };

  return (
    <nav
      aria-label={t('chat.rooms')}
      className="hidden w-64 shrink-0 flex-col border-r border-line bg-surface lg:flex xl:w-72"
    >
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line pl-4 pr-2">
        <h2 className="text-sm font-semibold text-content">{t('chat.rooms')}</h2>
        {canCreate ? (
          <NewRoom creating={creating} createError={createError} onCreate={onCreate} />
        ) : null}
      </div>
      {all.length > 1 ? (
        <FindRoom
          value={find}
          onChange={setFind}
          onDown={() => rowsShown()[0]?.focus()}
          onEnter={() => {
            const first = tabs[0];
            if (first) pick(first.id);
          }}
        />
      ) : null}
      <ul ref={list} className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain p-2">
        {tabs.length === 0 ? (
          <li className="px-2 py-3 text-xs text-muted">
            {t('chat.noRoomMatches', { query: find.trim() })}
          </li>
        ) : null}
        {tabs.map((tab) => (
          <li key={tab.id}>
            <RailRow
              workspaceId={workspaceId}
              tab={tab}
              // One stop on Tab for the whole list (the open room, else the first); Up and Down move within it.
              stop={tab.id === (tabs.find((each) => each.here)?.id ?? tabs[0]?.id)}
              drafted={!tab.here && drafts.has(chatDraftBox(tab.id))}
              onPick={() => pick(tab.id)}
              onMenu={(at) => setMenu({ at, id: tab.id })}
              onKey={(event) => onKey(event, tab)}
            />
          </li>
        ))}
      </ul>
      <ActionMenu
        at={menu?.at ?? null}
        actions={choices}
        label={t('chat.roomActions')}
        onClose={() => setMenu(null)}
      />
    </nav>
  );
}

/**
 * The box at the top of the list that narrows it to the rooms whose name or
 * topic holds what is typed: Down goes into the list, Enter opens the first
 * match, Escape empties it.
 */
function FindRoom({
  value,
  onChange,
  onDown,
  onEnter,
}: {
  value: string;
  onChange: (value: string) => void;
  onDown: () => void;
  onEnter: () => void;
}) {
  const { t } = useT();
  return (
    <div className="shrink-0 px-2 pt-2">
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            onDown();
          } else if (event.key === 'Enter') {
            event.preventDefault();
            onEnter();
          } else if (event.key === 'Escape' && value) {
            event.preventDefault();
            onChange('');
          }
        }}
        aria-label={t('chat.findRoom')}
        placeholder={t('chat.findRoom')}
        autoComplete="off"
        spellCheck={false}
        className="h-9 w-full rounded-lg border border-line bg-raised px-3 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
    </div>
  );
}

/** Where Up, Down, Home and End move the focus along the rooms; null for other keys. */
function stepAlong(key: string, at: number, count: number): number | null {
  if (count === 0 || at < 0) return null;
  if (key === 'ArrowDown') return Math.min(at + 1, count - 1);
  if (key === 'ArrowUp') return Math.max(at - 1, 0);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** When a room's newest message came, short: its time today, else "Yesterday" or the day. */
function whenListed(at: string, now: Date): string {
  return isSameDay(at, now) ? formatTime(at) : formatDaySeparator(at, now);
}

/** A row's ink: colour for news alone, the open room on a tint, muted rooms faint. */
function rowLook(tab: RoomTab) {
  const news = tab.waiting > 0;
  const name = news || tab.here ? 'font-semibold text-content' : 'text-content';
  return {
    row: tab.here ? 'bg-content/[0.07]' : 'hover:bg-content/[0.04]',
    mark: news ? 'bg-accent/15 text-accent-soft' : 'bg-content/[0.06] text-faint',
    name: tab.muted && !news ? 'text-faint' : name,
    when: news ? 'font-medium text-accent-soft' : 'text-faint',
    line: news ? 'text-muted' : 'text-faint',
  };
}

/** What a row says under the name: a draft waiting, else the newest message, else the topic. */
function SecondLine({
  drafted,
  last,
  topic,
}: {
  drafted: boolean;
  last: { authorId: string; authorName: string; body: string; image: unknown } | null;
  topic: string | null;
}) {
  const myId = useMyId();
  const { t, locale } = useT();
  if (drafted) return <span className="font-medium text-accent-soft">{t('chat.fact.draft')}</span>;
  return <>{last ? previewOf(last, myId, locale) : (topic ?? t('chat.noMessages'))}</>;
}

/** One room in the list: its mark, name and newest message, and on the right when and how many wait. */
function RailRow({
  workspaceId,
  tab,
  stop,
  drafted,
  onPick,
  onMenu,
  onKey,
}: {
  workspaceId: string;
  tab: RoomTab;
  /** The list's one stop on Tab. */
  stop: boolean;
  drafted: boolean;
  onPick: () => void;
  onMenu: (at: MenuPoint) => void;
  onKey: (event: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const latest = useLatestMessage(workspaceId, tab.id);
  const last = latest.data?.messages[0] ?? null;
  const look = rowLook(tab);
  const { t } = useT();
  return (
    <button
      type="button"
      data-room-row={tab.id}
      tabIndex={stop ? 0 : -1}
      aria-current={tab.here ? 'true' : undefined}
      aria-label={drafted ? `${tab.label}, ${t('chat.tab.draft')}` : tab.label}
      onClick={onPick}
      onContextMenu={(event) => {
        if (event.shiftKey) return;
        event.preventDefault();
        onMenu({ x: event.clientX, y: event.clientY });
      }}
      onKeyDown={onKey}
      className={`grid w-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft ${look.row}`}
    >
      <span
        aria-hidden="true"
        className={`row-span-2 flex size-9 items-center justify-center rounded-lg text-base font-semibold ${look.mark}`}
      >
        #
      </span>
      <span className={`flex min-w-0 items-center gap-1 text-sm ${look.name}`}>
        <span className="truncate">{tab.name}</span>
        {tab.pinned ? (
          <PushPinSimpleIcon aria-hidden="true" size={11} className="shrink-0 text-faint" />
        ) : null}
        {tab.muted ? (
          <BellSlashIcon aria-hidden="true" size={11} className="shrink-0 text-faint" />
        ) : null}
      </span>
      <span aria-hidden="true" className={`text-[11px] tabular-nums ${look.when}`}>
        {last ? whenListed(last.createdAt, new Date()) : ''}
      </span>
      <span aria-hidden="true" className={`min-w-0 truncate text-xs ${look.line}`}>
        <SecondLine drafted={drafted} last={last} topic={tab.topic} />
      </span>
      <span aria-hidden="true" className="flex justify-end">
        <Badge tab={tab} />
      </span>
    </button>
  );
}
