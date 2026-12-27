'use client';

import {
  CHAT_PROVIDER_NAMES,
  CHAT_PROVIDERS,
  type ChatEvent,
  type ChatProvider,
  contracts,
  type ResponseOf,
} from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { type Board, FIELD, messageOf } from './chat-ui.ts';

/**
 * A board's news to a Slack or Discord channel, for admins: the channel's
 * webhook address and the news it wants. Saved addresses show only their
 * last four characters, with how the last post went.
 */

type Feed = ResponseOf<(typeof contracts)['chat.settings']>['feeds'][number];

const EVENT_TEXT: Readonly<Record<ChatEvent, MessageKey>> = {
  approval_asked: 'chatBridge.event.approval_asked',
  issue_done: 'chatBridge.event.issue_done',
  status_changed: 'chatBridge.event.status_changed',
  issue_created: 'chatBridge.event.issue_created',
  comment: 'chatBridge.event.comment',
};

/** The order the choices read in: as things happen to an issue. */
const EVENT_ORDER: readonly ChatEvent[] = [
  'issue_created',
  'status_changed',
  'comment',
  'approval_asked',
  'issue_done',
];

const PLACEHOLDERS: Readonly<Record<ChatProvider, string>> = {
  slack: 'https://hooks.slack.com/services/…',
  discord: 'https://discord.com/api/webhooks/…',
};

function NewFeed({
  workspaceId,
  boards,
  onMade,
}: {
  workspaceId: string;
  boards: readonly Board[];
  onMade: () => void;
}) {
  const { t } = useT();
  const [projectId, setProjectId] = useState('');
  const [provider, setProvider] = useState<ChatProvider>('slack');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<ChatEvent[]>(['issue_created', 'issue_done']);
  const board = projectId || boards[0]?.id || '';
  const create = useMutation({
    mutationFn: () =>
      call(contracts['chat.feeds.create'], {
        params: { workspaceId },
        body: { projectId: board, provider, webhookUrl: url.trim(), events },
      }),
    onSuccess: () => {
      setUrl('');
      onMade();
    },
  });
  const toggle = (event: ChatEvent) =>
    setEvents((list) =>
      list.includes(event) ? list.filter((e) => e !== event) : [...list, event],
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };

  return (
    <form
      onSubmit={submit}
      aria-labelledby="new-chat-feed"
      className="space-y-3 rounded-xl border border-line bg-raised p-4"
    >
      <h4 id="new-chat-feed" className="text-sm font-semibold text-content">
        {t('chatBridge.newFeed')}
      </h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-faint">
          {t('chatBridge.feedBoard')}
          <select
            className={`${FIELD} mt-1`}
            required
            value={board}
            onChange={(e) => setProjectId(e.target.value)}
          >
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-faint">
          {t('chatBridge.feedApp')}
          <select
            className={`${FIELD} mt-1`}
            value={provider}
            onChange={(e) => setProvider(e.target.value as ChatProvider)}
          >
            {CHAT_PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {CHAT_PROVIDER_NAMES[p]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-xs text-faint">
        {t('chatBridge.feedUrl')}
        <input
          className={`${FIELD} mt-1 font-mono`}
          required
          type="url"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={PLACEHOLDERS[provider]}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <fieldset>
        <legend className="text-xs text-faint">{t('chatBridge.feedWhen')}</legend>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {EVENT_ORDER.map((event) => (
            <label key={event} className="flex items-center gap-2 text-sm text-content">
              <input
                type="checkbox"
                checked={events.includes(event)}
                onChange={() => toggle(event)}
              />
              {t(EVENT_TEXT[event])}
            </label>
          ))}
        </div>
      </fieldset>
      <Button
        type="submit"
        variant="primary"
        disabled={create.isPending || events.length === 0 || !board}
      >
        {create.isPending ? t('chatBridge.adding') : t('chatBridge.addFeed')}
      </Button>
      {create.error ? (
        <InlineError>{messageOf(create.error, t('chatBridge.failed'))}</InlineError>
      ) : null}
    </form>
  );
}

function FeedRow({
  workspaceId,
  feed,
  boardName,
  onChange,
}: {
  workspaceId: string;
  feed: Feed;
  boardName: string;
  onChange: () => void;
}) {
  const { t } = useT();
  const update = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['chat.feeds.update'], {
        params: { workspaceId, feedId: feed.id },
        body: { enabled },
      }),
    onSuccess: onChange,
  });
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['chat.feeds.delete'], { params: { workspaceId, feedId: feed.id } }),
    onSuccess: onChange,
  });
  const app = CHAT_PROVIDER_NAMES[feed.provider];
  const sentAt = dateFormat({ dateStyle: 'medium', timeStyle: 'short' });
  return (
    <li className="rounded-xl border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 text-content">
          <span className="font-medium">{boardName}</span>
          <span className="text-muted"> → {app}</span>
          <span className="ml-2 font-mono text-xs text-faint">
            {t('chatBridge.addressEnding', { ending: feed.urlEnding })}
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-xs text-faint">
            {feed.enabled ? t('chatBridge.on') : t('chatBridge.off')}
          </span>
          <Button
            size="sm"
            disabled={update.isPending}
            aria-label={t(feed.enabled ? 'chatBridge.turnOffFeed' : 'chatBridge.turnOnFeed', {
              board: boardName,
            })}
            onClick={() => update.mutate(!feed.enabled)}
          >
            {feed.enabled ? t('chatBridge.turnOff') : t('chatBridge.turnOn')}
          </Button>
          <DeleteButton
            allowed
            kind="feed"
            name={`${boardName} → ${app}`}
            onConfirm={() => remove.mutateAsync()}
          />
        </span>
      </div>
      <p className="mt-1 text-xs text-faint">
        {EVENT_ORDER.filter((e) => feed.events.includes(e))
          .map((e) => t(EVENT_TEXT[e]))
          .join(', ')}
      </p>
      <p className="mt-1 text-xs text-faint">
        {feed.lastSentAt
          ? t('chatBridge.lastSent', { when: sentAt.format(new Date(feed.lastSentAt)) })
          : t('chatBridge.neverSent')}
        {feed.lastError ? (
          <span className="ml-2 text-danger-soft">
            {t('chatBridge.lastError', { error: feed.lastError })}
          </span>
        ) : null}
      </p>
      {update.error || remove.error ? (
        <InlineError>{messageOf(update.error ?? remove.error, t('chatBridge.failed'))}</InlineError>
      ) : null}
    </li>
  );
}

export function ChatFeeds({
  workspaceId,
  feeds,
  boards,
  onChange,
}: {
  workspaceId: string;
  feeds: readonly Feed[];
  boards: readonly Board[];
  onChange: () => void;
}) {
  const { t } = useT();
  const names = new Map(boards.map((b) => [b.id, b.name]));
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-content">{t('chatBridge.feedsHeading')}</h3>
        <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-faint">
          {t('chatBridge.feedsLead')}
        </p>
      </div>
      {feeds.length === 0 ? (
        <p className="text-xs text-faint">{t('chatBridge.noFeeds')}</p>
      ) : (
        <ul className="space-y-2.5">
          {feeds.map((feed) => (
            <FeedRow
              key={feed.id}
              workspaceId={workspaceId}
              feed={feed}
              boardName={names.get(feed.projectId) ?? t('chatBridge.goneBoard')}
              onChange={onChange}
            />
          ))}
        </ul>
      )}
      <NewFeed workspaceId={workspaceId} boards={boards} onMade={onChange} />
    </div>
  );
}
