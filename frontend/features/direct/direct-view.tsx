'use client';

import type { Role } from '@robis/shared';
import { useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ON_TINT_FAINT } from '../../lib/selection-ink.ts';
import { ago } from '../../lib/time.ts';
import { useMemberAvatars } from '../../lib/use-member-avatars.ts';
import { type Conversation, conversationName, unreadIds } from './direct-model.ts';
import { BlockedList } from './direct-safety.tsx';
import { DirectSearch, DirectSearchResults, DownloadDirect } from './direct-search.tsx';
import { DirectThread } from './direct-thread.tsx';
import { mayStart, StartDirect } from './start-direct.tsx';
import { useConversations, useMarkAllDirectRead } from './use-direct.ts';

/**
 * Direct messages: your conversations on the left, the open one on the
 * right. On a phone one at a time: the list, or the conversation with a
 * way back to it.
 */
export function DirectView({
  workspaceId,
  role,
  selectedId,
  startWith = null,
  onSelect,
}: {
  workspaceId: string;
  role: Role | undefined;
  selectedId: string | null;
  /** Someone to open New message with, picked: Message on their profile. */
  startWith?: string | null;
  /** Choosing a conversation, or none, also lets go of `startWith`. */
  onSelect: (conversationId: string | null) => void;
}) {
  const { t } = useT();
  const [opened, setOpened] = useState(false);
  const starting = opened || (startWith !== null && mayStart(role));
  const setStarting = (on: boolean) => {
    setOpened(on);
    if (!on && startWith !== null) onSelect(selectedId);
  };
  const showThread = selectedId !== null && !starting;

  return (
    <div className="flex h-full min-h-0">
      <aside
        aria-label={t('direct.conversations')}
        className={`w-full shrink-0 flex-col border-line md:flex md:w-72 md:border-r ${
          showThread ? 'hidden' : 'flex'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h1 className="text-sm font-semibold text-content">{t('nav.direct')}</h1>
          {mayStart(role) ? (
            <Button size="sm" variant="secondary" onClick={() => setStarting(true)}>
              {t('direct.newMessage')}
            </Button>
          ) : null}
        </div>
        <ConversationsPane
          workspaceId={workspaceId}
          role={role}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </aside>

      <div
        className={`min-h-0 min-w-0 flex-1 md:flex ${showThread || starting ? 'flex' : 'hidden'}`}
      >
        {starting ? (
          <div className="w-full max-w-lg">
            <StartDirect
              workspaceId={workspaceId}
              startWith={startWith}
              onCancel={() => setStarting(false)}
              onStarted={(id) => {
                setOpened(false);
                onSelect(id);
              }}
            />
          </div>
        ) : selectedId ? (
          <DirectThread
            key={selectedId}
            workspaceId={workspaceId}
            conversationId={selectedId}
            onBack={() => onSelect(null)}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6">
            <p className="max-w-xs text-center text-sm text-faint">{t('direct.pickOne')}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Mark all read, over the list, while anything in it waits; muted ones too. */
function MarkAllRead({
  workspaceId,
  list,
}: {
  workspaceId: string;
  list: readonly Conversation[];
}) {
  const { t } = useT();
  const markAll = useMarkAllDirectRead(workspaceId);
  const ids = unreadIds(list);
  if (ids.length === 0 && !markAll.isError) return null;
  return (
    <div className="flex items-center justify-end gap-2 px-4 pt-2">
      {markAll.isError ? (
        <p role="alert" className="mr-auto text-xs text-danger-soft">
          {t('direct.markAllFailed')}
        </p>
      ) : null}
      {ids.length > 0 ? (
        <button
          type="button"
          disabled={markAll.isPending}
          onClick={() => markAll.mutate(ids)}
          className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
        >
          {t('inbox.markAllRead')}
        </button>
      ) : null}
    </div>
  );
}

/** The list side: search over your conversations, or the conversations themselves. */
function ConversationsPane({
  workspaceId,
  role,
  selectedId,
  onSelect,
}: {
  workspaceId: string;
  role: Role | undefined;
  selectedId: string | null;
  onSelect: (conversationId: string) => void;
}) {
  const { t } = useT();
  const conversations = useConversations(workspaceId);
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const list = conversations.data?.conversations ?? [];
  return (
    <>
      {conversations.isError ? (
        <p role="alert" className="p-4 text-sm text-muted">
          {t('direct.notOn')}
        </p>
      ) : (
        <>
          {list.length > 0 ? <DirectSearch query={query} onQuery={setQuery} /> : null}
          {searching ? null : <MarkAllRead workspaceId={workspaceId} list={list} />}
          {searching ? (
            <DirectSearchResults workspaceId={workspaceId} query={query} onSelect={onSelect} />
          ) : (
            <ConversationList list={list} selectedId={selectedId} onSelect={onSelect} />
          )}
        </>
      )}
      {conversations.isSuccess && list.length === 0 ? (
        <p className="px-4 py-6 text-sm text-faint">
          {mayStart(role) ? t('direct.noneStart') : t('direct.noneWait')}
        </p>
      ) : null}
      <BlockedList workspaceId={workspaceId} />
      {list.length > 0 ? <DownloadDirect workspaceId={workspaceId} /> : null}
    </>
  );
}

function ConversationList({
  list,
  selectedId,
  onSelect,
}: {
  list: readonly Conversation[];
  selectedId: string | null;
  onSelect: (conversationId: string) => void;
}) {
  const { t, locale } = useT();
  const avatars = useMemberAvatars();
  return (
    <ul className="min-h-0 flex-1 space-y-px overflow-y-auto p-2">
      {list.map((conversation) => {
        const first = conversation.people[0];
        const active = conversation.id === selectedId;
        const waiting = conversation.unread > 0 && !conversation.muted;
        return (
          <li key={conversation.id}>
            <button
              type="button"
              onClick={() => onSelect(conversation.id)}
              aria-current={active ? 'page' : undefined}
              className={`group flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                active
                  ? 'bg-accent/15 text-content'
                  : 'text-muted hover:bg-raised hover:text-content'
              }`}
            >
              {first ? (
                <Avatar
                  name={first.name}
                  seed={first.id}
                  avatar={avatars.get(first.id) ?? null}
                  size="md"
                />
              ) : (
                <span className="h-8 w-8 shrink-0 rounded-full bg-raised" aria-hidden />
              )}
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate text-sm ${waiting ? 'font-semibold text-content' : ''}`}
                >
                  {conversationName(conversation, locale)}
                </span>
                <span className={`block truncate text-[0.6875rem] ${ON_TINT_FAINT}`}>
                  {conversation.readOnly ? `${t('direct.readOnly')} · ` : ''}
                  {ago(conversation.lastMessageAt)}
                </span>
              </span>
              {waiting ? (
                <span className="shrink-0 rounded-full bg-accent px-1.5 text-[0.6875rem] font-medium tabular-nums text-accent-contrast">
                  {conversation.unread}
                  <span className="sr-only"> {t('inbox.unread')}</span>
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
