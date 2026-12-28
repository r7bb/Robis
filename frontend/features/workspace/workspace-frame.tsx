'use client';

import {
  contracts,
  type HuddleServerMessage,
  resolveTheme,
  type Scope,
  type ServerEvent,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OwnLinksProvider } from '../../components/own-link.tsx';
import { ErrorState } from '../../components/ui/primitives.tsx';
import { ApiError, call, type Member } from '../../lib/api.ts';
import { tabAt, tabHref } from '../../lib/app-tabs.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { PEEK_PARAM } from '../../lib/links.ts';
import { meQuery } from '../../lib/me-query.ts';
import { type Typing, useRealtime } from '../../lib/realtime.ts';
import { remembered as keptRead } from '../../lib/remembered.ts';
import { rememberTheme, useApplyTheme, useLastTheme } from '../../lib/theme.ts';
import { useRequireAvatar } from '../../lib/use-require-avatar.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { QuickCapture } from '../capture/quick-capture.tsx';
import { useChannels } from '../chat/use-chat.ts';
import { CoursePrompt } from '../course/course-consent.tsx';
import { FirstWeekCard } from '../first-week/first-week-card.tsx';
import { HuddleProvider } from '../huddles/huddle-provider.tsx';
import { IssuePeek } from '../issues/issue-peek.tsx';
import { CatchUpLink } from '../joining/catch-up-link.tsx';
import { SandboxBanner } from '../sandbox/sandbox-banner.tsx';
import { StoriesProvider } from '../stories/stories-context.tsx';
import { AppTabs } from './app-tabs.tsx';
import { type ChatControls, ChatControlsProvider, type ChatDraft } from './chat-controls.tsx';
import { ChatPanel } from './chat-panel.tsx';
import { chatPlace } from './chat-panel-model.ts';
import { type FrameChat, FrameChatProvider } from './frame-chat.tsx';
import { type Live, LiveProvider } from './live.tsx';
import { PullToRefresh } from './pull-to-refresh.tsx';
import { Sidebar } from './sidebar.tsx';
import { TopBar } from './top-bar.tsx';
import { measureTopBar } from './top-bar-height.ts';
import { TwoFactorNeeded } from './two-factor-needed.tsx';
import { useChatPanel } from './use-chat-panel.ts';
import { useFocusMode } from './use-focus-mode.ts';
import { useOpenRoom } from './use-open-room.ts';
import { useTabSwipe } from './use-tab-swipe.ts';
import { WorkspaceShortcuts } from './workspace-shortcuts.tsx';
import './chat-beside.css';

/**
 * The workspace, in three parts and each thing in one place: where things
 * are on the left (boards, docs, and the way to meetings, activity and
 * people), the board or page in the middle, and the chat on the right with
 * its rooms and the team at its top.
 *
 * A layout, so moving from one board to another keeps the frame, the open
 * room and the one live connection; only the middle changes.
 */

/** What the frame shows: the workspace, the board on show, the open room and any issue open. */
function frameScopes(
  projectId: string | null,
  channelId: string | null,
  issueIds: readonly string[],
): Scope[] {
  return [
    { kind: 'workspace' },
    ...(projectId ? [{ kind: 'project' as const, projectId }] : []),
    ...(channelId ? [{ kind: 'channel' as const, channelId }] : []),
    ...[...new Set(issueIds)].map((issueId) => ({ kind: 'issue' as const, issueId })),
  ];
}

function avatarsOf(members: Member[] | undefined) {
  return new Map((members ?? []).map((member) => [member.userId, member.avatar]));
}

/** The one live connection, and a way for the board to hear it. */
function useFrameLive(
  workspaceId: string,
  projectId: string | null,
  channelId: string | null,
  /** The issue on its own page and the one peeked, either or both. */
  issueIds: readonly string[],
  /** Where you are, as others see it: the board, or the document, open. */
  location: string | null,
) {
  const listeners = useRef(new Set<(event: ServerEvent) => void>());
  const typists = useRef(new Set<(typing: Typing) => void>());
  const huddlers = useRef(new Set<(message: HuddleServerMessage) => void>());
  const { presence, state, sendTyping, sendHuddle } = useRealtime(
    workspaceId,
    location,
    (event) => {
      for (const listener of listeners.current) listener(event);
    },
    {
      scopes: frameScopes(projectId, channelId, issueIds),
      onTyping: (typing) => {
        for (const listener of typists.current) listener(typing);
      },
      onHuddle: (message) => {
        for (const listener of huddlers.current) listener(message);
      },
    },
  );
  const subscribe = useCallback((listener: (event: ServerEvent) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const subscribeTyping = useCallback((listener: (typing: Typing) => void) => {
    typists.current.add(listener);
    return () => {
      typists.current.delete(listener);
    };
  }, []);
  const subscribeHuddle = useCallback((listener: (message: HuddleServerMessage) => void) => {
    huddlers.current.add(listener);
    return () => {
      huddlers.current.delete(listener);
    };
  }, []);
  return useMemo<Live>(
    () => ({
      presence,
      state,
      subscribe,
      subscribeTyping,
      sendTyping,
      subscribeHuddle,
      sendHuddle,
    }),
    [presence, state, subscribe, subscribeTyping, sendTyping, subscribeHuddle, sendHuddle],
  );
}

/** The workspace would not open: two-factor owed (C4), or anything else. */
function FrameError({ error }: { error: unknown }) {
  const { locale } = useT();
  if (error instanceof ApiError && error.code === 'two_factor_required') {
    return <TwoFactorNeeded message={error.message} />;
  }
  return <ErrorState message={(error as Error).message} locale={locale} />;
}

/** Where you are, as teammates see it: the board, the document or the issue open, if any. */
function useFrameLocation(): string | null {
  const { projectId, documentId, issueId } = useParams<{
    projectId?: string;
    documentId?: string;
    issueId?: string;
  }>();
  return projectId ?? documentId ?? issueId ?? null;
}

/** The phone's width, where Chat is a screen of its own rather than a panel. */
const PHONE = '(max-width: 767px)';

/**
 * Show the chat: on a phone its screen (the tab bar's Chat), unless already
 * there; wider, the panel beside the page.
 */
function useShowChat(workspaceId: string, setOpen: (open: boolean) => void) {
  const router = useRouter();
  const pathname = usePathname();
  const here = useRef(pathname);
  here.current = pathname;
  return useCallback(() => {
    if (!window.matchMedia(PHONE).matches) return setOpen(true);
    const screen = tabHref('chat', workspaceId);
    if (here.current !== screen) router.push(`${screen}${window.location.search}`);
  }, [router, workspaceId, setOpen]);
}

export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const { t } = useT();
  const {
    workspaceId,
    projectId = null,
    issueId = null,
  } = useParams<{
    workspaceId: string;
    projectId?: string;
    issueId?: string;
  }>();
  const location = useFrameLocation();
  const pathname = usePathname();

  // Kept on the device, as the issue page keeps them, so an issue seen
  // before opens in its frame with the network off (C8).
  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });
  const me = useQuery({
    ...meQuery(),
    retry: false,
  });
  useRequireAvatar(me.data);
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: keptRead(`members:${workspaceId}`, () =>
      call(contracts['members.list'], { params: { workspaceId } }),
    ),
  });

  const channels = useChannels(workspaceId);
  const rooms = channels.data?.channels ?? [];
  const { channelId, choose, askedAt } = useOpenRoom(rooms);
  // The issue on its own page and the one in the peek, if any, so their changes reach them live.
  const peeked = useSearchParams().get(PEEK_PARAM);
  const issueIds = useMemo(
    () => [issueId, peeked].filter((id): id is string => id !== null),
    [issueId, peeked],
  );
  const live = useFrameLive(workspaceId, projectId, channelId, issueIds, location);

  const chat = useChatPanel(chatPlace(pathname, workspaceId));
  const showChat = useShowChat(workspaceId, chat.setOpen);
  const focus = useFocusMode();
  const { leave: leaveFocus } = focus;
  // A room asked for (the palette, or chosen in the chat) is shown.
  useEffect(() => {
    if (!askedAt) return;
    leaveFocus();
    showChat();
  }, [askedAt, showChat, leaveFocus]);

  // What the middle asks of the chat (Discuss, a room to show).
  const [draft, setDraft] = useState<ChatDraft | null>(null);
  const controls = useMemo<ChatControls>(
    () => ({
      discuss: (text) => {
        setDraft({ text, at: Date.now() });
        leaveFocus();
        showChat();
      },
      openRoom: choose,
    }),
    [choose, showChat, leaveFocus],
  );
  const clearDraft = useCallback(() => setDraft(null), []);

  // The phone's drawer closes once it has taken you somewhere.
  const [menuOpen, setMenuOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each new address
  useEffect(() => setMenuOpen(false), [pathname]);

  // The last theme seen until this one loads, so moving between workspaces
  // does not flash the default.
  const remembered = useLastTheme();
  const theme = resolveTheme(workspace.data?.workspace.theme ?? remembered).id;
  useApplyTheme(theme);
  rememberTheme(workspace.data?.workspace.theme);
  const avatarsById = useMemo(() => avatarsOf(members.data?.members), [members.data]);
  const onlineIds = useMemo(
    () => new Set(live.presence.map((user) => user.userId)),
    [live.presence],
  );
  const frameChat = useFrameChatValue({
    workspaceId,
    rooms,
    channel: rooms.find((room) => room.id === channelId) ?? null,
    onSelect: choose,
    role: workspace.data?.workspace.role,
    currentUserId: me.data?.user.id ?? null,
    avatars: avatarsById,
    members: members.data?.members,
    onlineIds,
    draft,
    onDraftUsed: clearDraft,
  });
  // On a phone, a finger swipes the middle between the five screens.
  const middle = useRef<HTMLElement>(null);
  const screen = tabAt(pathname, workspaceId);
  useTabSwipe(middle, workspaceId, screen, () => setMenuOpen(true));
  // The Chat screen is the chat itself: the sheet stays away rather than show it twice.
  const sheetChat = screen === 'chat' ? null : frameChat;

  if (workspace.isError) return <FrameError error={workspace.error} />;

  const role = workspace.data?.workspace.role;

  return (
    // `h-dvh`, not `h-screen`: on mobile Safari 100vh includes the browser's
    // own bars, and the message box would sit below the fold.
    <LiveProvider value={live}>
      <HuddleProvider workspaceId={workspaceId}>
        <StoriesProvider
          workspaceId={workspaceId}
          workspace={workspace.data?.workspace}
          me={me.data?.user}
          members={members.data?.members}
        >
          <OwnLinksProvider workspaceId={workspaceId}>
            <ChatControlsProvider value={controls}>
              <FrameChatProvider value={frameChat}>
                <div
                  ref={measureTopBar}
                  data-app-frame=""
                  // Beside the open chat, a board lets its empty columns go narrow (chat-beside.css).
                  data-chat-beside={
                    chat.open && !chat.overlay && !focus.on && sheetChat ? '' : undefined
                  }
                  className="flex h-dvh flex-col overflow-hidden bg-surface"
                >
                  <a
                    href="#main"
                    className="sr-only rounded-md bg-accent px-3 py-1.5 text-sm text-accent-contrast focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50"
                  >
                    {t('frame.skipToMain')}
                  </a>
                  {/* On paper, the page alone: the app around it is left off (globals.css). */}
                  <div data-print-hide="" className="contents">
                    <SandboxBanner until={me.data?.user.sandboxUntil} />
                    <TopBar
                      workspaceId={workspaceId}
                      workspaceName={workspace.data?.workspace.name ?? '…'}
                      role={role}
                      demo={workspace.data?.workspace.demo === true}
                      chatOpen={chat.open && !focus.on}
                      onToggleChat={() => {
                        // In focus mode the chat is put away, not shut: leave it and show the chat.
                        if (focus.on) {
                          focus.leave();
                          chat.setOpen(true);
                          return;
                        }
                        chat.setOpen(!chat.open);
                      }}
                      focusOn={focus.on}
                      onToggleFocus={focus.toggle}
                      menuOpen={menuOpen}
                      onOpenMenu={() => setMenuOpen(true)}
                    />
                  </div>

                  <div className="flex min-h-0 flex-1">
                    {/* In focus mode only the phone's drawer, if asked for, shows the rail. */}
                    {focus.on && !menuOpen ? null : (
                      <div data-print-hide="" className="contents">
                        <Sidebar
                          workspaceId={workspaceId}
                          projectId={projectId}
                          role={role}
                          theme={theme}
                          open={menuOpen}
                          onClose={() => setMenuOpen(false)}
                        />
                      </div>
                    )}

                    {/* The peek sits over the right of the middle, not over the chat. */}
                    <div data-push="" className="relative flex min-h-0 min-w-0 flex-1">
                      {/*
                       * The page runs up under the frosted top bar, so the bar
                       * has something to blur: pulled up by the bar's height
                       * (measured into `--top-bar-h`, top-bar-height.ts) and
                       * padded down by as much, so at rest it starts below the
                       * bar, and scrolled to (an anchor, a found card) it stops
                       * below it too. Only this column: the rail and the chat
                       * do not scroll under it. `--sticky-top` is where a sticky
                       * part of the page stops, below the bar; the peek is not
                       * in here, so its own sticky parts stop at its top.
                       */}
                      <main
                        ref={middle}
                        id="main"
                        tabIndex={-1}
                        className="-mt-[var(--top-bar-h,0px)] min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pt-[var(--top-bar-h,0px)] outline-none scroll-pt-[var(--top-bar-h,0px)] [--sticky-top:var(--top-bar-h,0px)]"
                      >
                        <CoursePrompt workspaceId={workspaceId} role={role} />
                        {/* For someone who joined: on the boards, where coming in lands. */}
                        {screen === 'boards' ? (
                          <>
                            <CatchUpLink workspaceId={workspaceId} />
                            <FirstWeekCard workspaceId={workspaceId} />
                          </>
                        ) : null}
                        {children}
                      </main>
                      <PullToRefresh page={middle} />
                      <IssuePeek />
                    </div>
                    <QuickCapture workspaceId={workspaceId} role={role} />
                    <WorkspaceShortcuts role={role} pathname={pathname} />

                    {sheetChat && !focus.on ? (
                      <div data-print-hide="" className="contents">
                        <ChatPanel {...sheetChat} panel={chat} />
                      </div>
                    ) : null}
                  </div>
                  {/* Focus mode has no key on a phone, so the tab bar is always there. */}
                  <AppTabs workspaceId={workspaceId} />
                </div>
              </FrameChatProvider>
            </ChatControlsProvider>
          </OwnLinksProvider>
        </StoriesProvider>
      </HuddleProvider>
    </LiveProvider>
  );
}

/** The chat as the panel and the phone's Chat screen both read it; null until the workspace says who you are. */
function useFrameChatValue(
  parts: Omit<FrameChat, 'role' | 'members'> & {
    role: FrameChat['role'] | undefined;
    members: FrameChat['members'] | undefined;
  },
): FrameChat | null {
  const { role, members, ...rest } = parts;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each part is listed; the object itself is new each render
  return useMemo(
    () => (role ? { ...rest, role, members: members ?? [] } : null),
    [
      role,
      members,
      rest.workspaceId,
      rest.rooms,
      rest.channel,
      rest.onSelect,
      rest.currentUserId,
      rest.avatars,
      rest.onlineIds,
      rest.draft,
      rest.onDraftUsed,
    ],
  );
}
