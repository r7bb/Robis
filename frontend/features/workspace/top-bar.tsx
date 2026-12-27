'use client';

import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  CaretDownIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import type { Role } from '@robis/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { NotificationBell } from '../../components/notification-bell.tsx';
import { SearchBox } from '../../components/search-box.tsx';
import { Kbd } from '../../components/ui/kbd.tsx';
import { DemoBadge } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { may } from '../../lib/permissions.ts';
import { AccountMenu } from '../account/account-menu.tsx';
import { PushPausedMark } from '../account/push-paused-mark.tsx';
import { openCapture } from '../capture/capture.ts';
import { PaletteButton } from '../command/palette-button.tsx';
import { NextMeetingChip } from './next-meeting-chip.tsx';
import { useCollapsedTitle } from './use-collapsed-title.ts';
import { WorkspaceMenu } from './workspace-menu.tsx';

/**
 * Breadcrumb, search, notifications, and you: the workspace's name opens
 * its settings, and your picture a menu of Account, Set status and Sign
 * out (account-menu.tsx), so the bar keeps to search, New and the Inbox.
 */
export function TopBar({
  workspaceId,
  workspaceName,
  role,
  demo,
  chatOpen,
  onToggleChat,
  menuOpen,
  onOpenMenu,
  focusOn,
  onToggleFocus,
}: {
  workspaceId: string;
  workspaceName: string;
  role: Role | undefined;
  /** A demo workspace (C5), labelled as one. */
  demo: boolean;
  /** Whether the chat is out; when it is not, a button brings it back. */
  chatOpen: boolean;
  onToggleChat: () => void;
  /** On a phone: the left rail as a drawer, and the way to open it. */
  menuOpen: boolean;
  onOpenMenu: () => void;
  /** Focus mode: the rails put away; the backslash key turns it too. */
  focusOn: boolean;
  onToggleFocus: () => void;
}) {
  // The New button starts on the board on screen, as C and the palette do.
  const { projectId } = useParams<{ projectId?: string }>();
  // A screen's big title, scrolled out of sight, takes the name's place on a phone.
  const title = useCollapsedTitle();
  const { t, locale } = useT();
  return (
    /*
     * Three columns with equal outer tracks, so the search box sits on the
     * true centre of the window whatever the breadcrumb and the right-hand
     * cluster measure. With `ml-auto` it was pushed against the presence
     * avatars and its placeholder was cut off mid-word.
     *
     * Below `md` the bar is one row, as an app's is: the workspace's name
     * (which opens the menu) and New, the inbox and you. Search is a tab in
     * the bar at the bottom (app-tabs.tsx).
     *
     * Frosted glass (globals.css `.glass-bar`): the page scrolls under it and
     * shows through, blurred. Solid where the blur is missing or less
     * see-through is asked for. `data-top-bar` is what the frame measures.
     */
    <header
      data-push=""
      data-top-bar=""
      className="glass-bar grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-line/70 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:min-h-14 md:py-2.5 md:pl-5 md:grid-cols-[minmax(6rem,1fr)_minmax(14rem,26rem)_auto] xl:grid-cols-[minmax(8rem,1fr)_minmax(18rem,34rem)_minmax(max-content,1fr)]"
    >
      {/* Every cell is placed explicitly. Left to auto-placement, the search
          box (the one item with a fixed row) claims the first column. */}
      <nav
        aria-label={t('top.breadcrumb')}
        className="crumb-bar col-start-1 row-start-1 flex min-w-0 items-center gap-2 text-sm"
      >
        {/* On a phone the word "Workspaces" left the workspace's own name
            one letter wide, so it shrinks to a back arrow there. */}
        <Link
          href="/workspaces"
          className="flex min-h-11 shrink-0 items-center rounded px-1 text-lg text-muted transition-colors hover:text-content md:min-h-0 md:px-0 md:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <span aria-hidden="true" className="lg:hidden">
            ‹
          </span>
          {/* The same word for everyone: hidden visually on a phone, still
              read aloud, so speech and screen-reader users hear the label a
              sighted user sees from `sm` up. */}
          <span className="sr-only lg:not-sr-only">{t('top.workspaces')}</span>
        </Link>
        <span aria-hidden="true" className="hidden text-faint lg:inline">
          /
        </span>
        {/* On a phone the name opens the menu, as an app's title does: the
            boards, docs and the rest are a tap away, not a row of words. */}
        <button
          type="button"
          data-menu-toggle
          aria-expanded={menuOpen}
          aria-controls="workspace-menu"
          aria-label={
            title
              ? t('top.openMenuIn', { title, name: workspaceName })
              : t('top.openMenu', { name: workspaceName })
          }
          onClick={onOpenMenu}
          className="flex min-h-11 min-w-0 items-center gap-1 rounded-md font-semibold text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:hidden"
        >
          {/* The title comes in as the name goes, in the same place (globals.css). */}
          <span className="collapsed-title grid min-w-0" data-showing={title ? 'title' : 'name'}>
            <span className="truncate [grid-area:1/1]">{workspaceName}</span>
            <span aria-hidden="true" className="truncate [grid-area:1/1]">
              {title ?? ''}
            </span>
          </span>
          <CaretDownIcon
            size={14}
            weight="bold"
            aria-hidden="true"
            className="shrink-0 text-muted"
          />
        </button>
        <WorkspaceMenu workspaceId={workspaceId} name={workspaceName} role={role} />
        {/* Only where there is room beside the name; the banner above says a demo is a demo. */}
        {demo ? (
          <span className="crumb-badge hidden shrink-0 lg:inline-flex">
            <DemoBadge locale={locale} />
          </span>
        ) : null}
        <NextMeetingChip />
      </nav>

      {/* On a phone, Search is a tab at the bottom instead. */}
      <div className="col-span-2 col-start-1 row-start-2 hidden md:col-span-1 md:col-start-2 md:row-start-1 md:block">
        <SearchBox
          workspaceId={workspaceId}
          trailing={<PaletteButton className="hidden md:flex" />}
        />
      </div>

      <div className="col-start-2 row-start-1 flex items-center justify-end gap-3 whitespace-nowrap md:col-start-3 [&>*]:shrink-0">
        {/* Who is here is shown once, at the top of the chat; this only
            brings the chat back when it is hidden. */}
        {/* An icon, its key in the tooltip: a way to put the rails away, not a word to read. */}
        <button
          type="button"
          onClick={onToggleFocus}
          aria-pressed={focusOn}
          aria-label={t('top.focusIcon')}
          aria-keyshortcuts={'\\'}
          title={focusOn ? t('top.focusOff') : t('top.focusOn')}
          className={`hidden size-8 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft lg:inline-flex ${
            focusOn ? 'bg-accent/15 text-content' : 'text-muted hover:bg-raised hover:text-content'
          }`}
        >
          {focusOn ? (
            <ArrowsOutSimpleIcon size={16} weight="bold" aria-hidden="true" />
          ) : (
            <ArrowsInSimpleIcon size={16} weight="bold" aria-hidden="true" />
          )}
        </button>
        {chatOpen ? null : (
          <button
            type="button"
            data-chat-toggle
            onClick={onToggleChat}
            title={t('top.showChat')}
            aria-keyshortcuts="Control+`"
            className="hidden rounded-md px-2 py-1 text-xs md:block text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('nav.chat')}
          </button>
        )}
        {may(role, 'newIssue') ? (
          <button
            type="button"
            onClick={() => openCapture(projectId ?? null)}
            title={t('top.newIssue')}
            aria-keyshortcuts="C"
            className="inline-flex size-11 items-center justify-center rounded-full transition-[color,background-color,border-color,transform] duration-[var(--micro)] ease-[var(--ease)] motion-safe:active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:size-auto md:min-h-8 md:gap-1.5 md:rounded-md md:border md:border-line md:bg-raised md:px-2.5 md:text-xs md:font-medium md:text-content md:hover:border-muted/50 md:motion-safe:active:scale-[0.98]"
          >
            {/* A plus on a phone, at the top, as work apps now put Create: still
                lime, drawn the size of the bar's other controls (the picture
                beside it), on a finger-sized target. */}
            <span
              aria-hidden="true"
              className="grid size-8 place-items-center rounded-full bg-accent text-accent-contrast md:hidden"
            >
              <PlusIcon size={16} weight="bold" />
            </span>
            {/* Read aloud everywhere, seen from md up: the name always holds the visible word. */}
            <span className="sr-only md:not-sr-only">{t('top.new')}</span>
            <span aria-hidden="true" className="hidden md:inline">
              <Kbd>C</Kbd>
            </span>
          </button>
        ) : null}
        <PushPausedMark />
        <NotificationBell />

        <AccountMenu />
      </div>
    </header>
  );
}
