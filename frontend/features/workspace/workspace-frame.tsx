'use client';

import { contracts, resolveTheme, type Scope, type ServerEvent } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorState } from '../../components/ui/primitives.tsx';
import { ApiError, call, type Member } from '../../lib/api.ts';
import { PEEK_PARAM } from '../../lib/links.ts';
import { type Typing, useRealtime } from '../../lib/realtime.ts';
import { rememberTheme, useApplyTheme, useLastTheme } from '../../lib/theme.ts';
import { useRequireAvatar } from '../../lib/use-require-avatar.ts';
import { pageShortcutsFor } from '../calendar/calendar-keys.ts';
import { QuickCapture } from '../capture/quick-capture.tsx';
import { useChannels } from '../chat/use-chat.ts';
import { IssuePeek } from '../issues/issue-peek.tsx';
import { SandboxBanner } from '../sandbox/sandbox-banner.tsx';
import { StoriesProvider } from '../stories/stories-context.tsx';
import { AppTabs } from './app-tabs.tsx';
import { type ChatControls, ChatControlsProvider, type ChatDraft } from './chat-controls.tsx';
import { ChatPanel } from './chat-panel.tsx';
import { type Live, LiveProvider } from './live.tsx';
import { Sidebar } from './sidebar.tsx';
import { TopBar } from './top-bar.tsx';
import { TwoFactorNeeded } from './two-factor-needed.tsx';
import { useChatPanel } from './use-chat-panel.ts';
import { useFocusMode } from './use-focus-mode.ts';
import { useOpenRoom } from './use-open-room.ts';
import { WorkspaceShortcuts } from './workspace-shortcuts.tsx';

/**
 * The workspace, in three parts and each thing in one place: where things
 * are on the left (boards, docs, and the way to meetings, activity and
 * people), the board or page in the middle, and the chat on the right with
 * its rooms and the team at its top.
 *
 * A layout, so moving from one board to another keeps the frame, the open
 * room and the one live connection; only the middle changes.
 */

/** What the frame shows: the workspace, the board on show and the open room. */
function frameScopes(
  projectId: string | null,
  channelId: string | null,
  issueId: string | null,
): Scope[] {
  return [
    { kind: 'workspace' },
    ...(projectId ? [{ kind: 'project' as const, projectId }] : []),
    ...(channelId ? [{ kind: 'channel' as const, channelId }] : []),
    ...(issueId ? [{ kind: 'issue' as const, issueId }] : []),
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
  issueId: string | null,
  /** Where you are, as others see it: the board, or the document, open. */
  location: string | null,
) {
  const listeners = useRef(new Set<(event: ServerEvent) => void>());
  const typists = useRef(new Set<(typing: Typing) => void>());
  const { presence, state, sendTyping } = useRealtime(
    workspaceId,
    location,
    (event) => {
      for (const listener of listeners.current) listener(event);
    },
    {
      scopes: frameScopes(projectId, channelId, issueId),
      onTyping: (typing) => {
        for (const listener of typists.current) listener(typing);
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
  return useMemo<Live>(
    () => ({ presence, state, subscribe, subscribeTyping, sendTyping }),
    [presence, state, subscribe, subscribeTyping, sendTyping],
  );
}

/** The workspace would not open: two-factor owed (C4), or anything else. */
function FrameError({ error }: { error: unknown }) {
  if (error instanceof ApiError && error.code === 'two_factor_required') {
    return <TwoFactorNeeded message={error.message} />;
  }
  return <ErrorState message={(error as Error).message} />;
}

/** Where you are, as teammates see it: the board or the document open, if any. */
function useFrameLocation(): string | null {
  const { projectId, documentId } = useParams<{ projectId?: string; documentId?: string }>();
  return projectId ?? documentId ?? null;
}

export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const { workspaceId, projectId = null } = useParams<{
    workspaceId: string;
    projectId?: string;
  }>();
  const location = useFrameLocation();
  const pathname = usePathname();

  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => call(contracts['workspaces.get'], { params: { workspaceId } }),
  });
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => call(contracts['auth.me']),
    retry: false,
  });
  useRequireAvatar(me.data);
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });

  const channels = useChannels(workspaceId);
  const rooms = channels.data?.channels ?? [];
  const { channelId, choose, askedAt } = useOpenRoom(rooms);
  // The issue open in the peek, if any, so its changes reach it live.
  const peeked = useSearchParams().get(PEEK_PARAM);
  const live = useFrameLive(workspaceId, projectId, channelId, peeked, location);

  const chat = useChatPanel();
  const { setOpen: setChatOpen } = chat;
  const focus = useFocusMode();
  const { leave: leaveFocus } = focus;
  // A room asked for (the palette, or chosen in the chat) is shown.
  useEffect(() => {
    if (!askedAt) return;
    leaveFocus();
    setChatOpen(true);
  }, [askedAt, setChatOpen, leaveFocus]);

  // What the middle asks of the chat (Discuss, a room to show).
  const [draft, setDraft] = useState<ChatDraft | null>(null);
  const controls = useMemo<ChatControls>(
    () => ({
      discuss: (text) => {
        setDraft({ text, at: Date.now() });
        leaveFocus();
        setChatOpen(true);
      },
      openRoom: choose,
    }),
    [choose, setChatOpen, leaveFocus],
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

  if (workspace.isError) return <FrameError error={workspace.error} />;

  const role = workspace.data?.workspace.role;

  return (
    // `h-dvh`, not `h-screen`: on mobile Safari 100vh includes the browser's
    // own bars, and the message box would sit below the fold.
    <LiveProvider value={live}>
      <StoriesProvider
        workspaceId={workspaceId}
        workspace={workspace.data?.workspace}
        me={me.data?.user}
        members={members.data?.members}
      >
        <ChatControlsProvider value={controls}>
          <div data-app-frame="" className="flex h-dvh flex-col overflow-hidden bg-surface">
            <a
              href="#main"
              className="sr-only rounded-md bg-accent px-3 py-1.5 text-sm text-accent-contrast focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50"
            >
              Skip to the main content
            </a>
            {/* On paper, the page alone: the app around it is left off (globals.css). */}
            <div data-print-hide="" className="contents">
              <SandboxBanner until={me.data?.user.sandboxUntil} />
              <TopBar
                workspaceId={workspaceId}
                workspaceName={workspace.data?.workspace.name ?? '…'}
                role={role}
                demo={workspace.data?.workspace.demo === true}
                userName={me.data?.user.name ?? null}
                userId={me.data?.user.id ?? null}
                userAvatar={me.data?.user.avatar ?? null}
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
              <div className="relative flex min-h-0 min-w-0 flex-1">
                <main
                  id="main"
                  tabIndex={-1}
                  className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain outline-none"
                >
                  {children}
                </main>
                <IssuePeek />
              </div>
              <QuickCapture workspaceId={workspaceId} role={role} />
              <WorkspaceShortcuts role={role} page={pageShortcutsFor(pathname)} />

              {role && !focus.on ? (
                <div data-print-hide="" className="contents">
                  <ChatPanel
                    workspaceId={workspaceId}
                    panel={chat}
                    rooms={rooms}
                    channel={rooms.find((room) => room.id === channelId) ?? null}
                    onSelect={choose}
                    role={role}
                    currentUserId={me.data?.user.id ?? null}
                    avatars={avatarsById}
                    members={members.data?.members ?? []}
                    onlineIds={onlineIds}
                    draft={draft}
                    onDraftUsed={clearDraft}
                  />
                </div>
              ) : null}
            </div>
            {/* Focus mode has no key on a phone, so the tab bar is always there. */}
            <AppTabs
              workspaceId={workspaceId}
              chatOpen={chat.open}
              onToggleChat={() => chat.setOpen(!chat.open)}
            />
          </div>
        </ChatControlsProvider>
      </StoriesProvider>
    </LiveProvider>
  );
}
