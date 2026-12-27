'use client';

import {
  CHAT_PROVIDER_NAMES,
  CHAT_PROVIDERS,
  type ChatProvider,
  contracts,
  type ResponseOf,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ChatFeeds } from './chat-feeds.tsx';
import { ChatSetupSteps } from './chat-setup-steps.tsx';
import { type Board, FIELD, messageOf } from './chat-ui.ts';

/**
 * Slack and Discord, for admins: connect each app with its key and choose
 * the board issues filed from it go on, then add board feeds to channels.
 * A saved key shows only its last four characters, and each app shows the
 * one Slack team or Discord server it answers once its first command came. The click-by-click
 * steps for making each app sit folded at the end.
 */

type Settings = ResponseOf<(typeof contracts)['chat.settings']>;
type Bridge = Settings['bridges'][number];

function CopyAddress({ address }: { address: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded-md bg-surface px-2 py-1.5 font-mono text-xs text-content">
        {address}
      </code>
      <Button
        size="sm"
        onClick={() => void navigator.clipboard.writeText(address).then(() => setCopied(true))}
      >
        {copied ? t('chatBridge.copied') : t('chatBridge.copy')}
      </Button>
    </div>
  );
}

/** A connected app: where its commands go, who has linked, and the one team it answers. */
function Connected({ provider, bridge }: { provider: ChatProvider; bridge: Bridge }) {
  const { t, plural } = useT();
  const pinned = provider === 'slack' ? 'chatBridge.pinnedSlack' : 'chatBridge.pinnedDiscord';
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted">{t('chatBridge.commandsAddress')}</p>
      <CopyAddress address={`${window.location.origin}${bridge.inboundPath}`} />
      <p className="text-xs text-faint">
        {plural('chatBridge.linked', bridge.linkedPeople, {
          count: String(bridge.linkedPeople),
        })}
      </p>
      <p className="text-xs text-faint">
        {bridge.teamId ? t(pinned, { team: bridge.teamId }) : t('chatBridge.notPinned')}
      </p>
    </div>
  );
}

function Connection({
  workspaceId,
  provider,
  bridge,
  boards,
  onChange,
}: {
  workspaceId: string;
  provider: ChatProvider;
  bridge: Bridge | null;
  boards: readonly Board[];
  onChange: () => void;
}) {
  const { t } = useT();
  const [key, setKey] = useState('');
  const [board, setBoard] = useState<string | null>(bridge?.defaultProjectId ?? null);
  const [saved, setSaved] = useState(false);
  const name = CHAT_PROVIDER_NAMES[provider];
  const save = useMutation({
    onMutate: () => setSaved(false),
    mutationFn: () =>
      call(contracts['chat.connect'], {
        params: { workspaceId, provider },
        body: { ...(key.trim() ? { verifyKey: key.trim() } : {}), defaultProjectId: board },
      }),
    onSuccess: () => {
      setKey('');
      setSaved(true);
      onChange();
    },
  });
  const disconnect = useMutation({
    mutationFn: () => call(contracts['chat.disconnect'], { params: { workspaceId, provider } }),
    onSuccess: onChange,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  const keyLabel = provider === 'slack' ? t('chatBridge.keySlack') : t('chatBridge.keyDiscord');
  const headingId = `chat-${provider}-heading`;

  return (
    <form
      onSubmit={submit}
      aria-labelledby={headingId}
      className="space-y-3 rounded-xl border border-line bg-raised p-4 text-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={headingId} className="font-semibold text-content">
          {name}
        </h3>
        <p className="text-xs text-faint">
          {bridge
            ? t('chatBridge.connectedEnding', { ending: bridge.keyEnding })
            : t('chatBridge.notConnected')}
        </p>
      </div>
      {bridge ? <Connected provider={provider} bridge={bridge} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-faint">
          {keyLabel}
          <input
            className={`${FIELD} mt-1 font-mono`}
            type="password"
            required={!bridge}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            aria-describedby={bridge ? `${headingId}-keep` : undefined}
          />
          {bridge ? (
            <span id={`${headingId}-keep`} className="mt-1 block">
              {t('chatBridge.keyKeep')}
            </span>
          ) : null}
        </label>
        <label className="block text-xs text-faint">
          {t('chatBridge.board')}
          <select
            className={`${FIELD} mt-1`}
            value={board ?? ''}
            onChange={(e) => setBoard(e.target.value || null)}
          >
            <option value="">{t('chatBridge.noBoard')}</option>
            {boards
              // An archived board takes no new issues; the one saved stays shown so it can be changed.
              .filter((b) => !b.archived || b.id === bridge?.defaultProjectId)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending
            ? t('chatBridge.saving')
            : bridge
              ? t('chatBridge.save')
              : t('chatBridge.connect')}
        </Button>
        {bridge ? (
          <DeleteButton
            allowed
            kind="connection"
            name={name}
            buttonText={t('chatBridge.disconnect')}
            cascade={t('chatBridge.disconnectCascade')}
            onConfirm={() => disconnect.mutateAsync()}
          />
        ) : null}
        <span role="status" className="text-xs text-faint">
          {saved ? t('chatBridge.saved') : ''}
        </span>
      </div>
      {save.error || disconnect.error ? (
        <InlineError>
          {messageOf(save.error ?? disconnect.error, t('chatBridge.failed'))}
        </InlineError>
      ) : null}
    </form>
  );
}

export function ChatBridgePanel({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const key = ['chat-bridge', workspaceId];
  const settings = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['chat.settings'], { params: { workspaceId } }),
  });
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const refresh = () => void client.invalidateQueries({ queryKey: key });
  const boards: Board[] = (projects.data?.projects ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    archived: p.archived,
  }));
  const bridges = settings.data?.bridges ?? [];

  return (
    <section aria-labelledby="chat-bridge-heading" className="space-y-4">
      <div>
        <h2 id="chat-bridge-heading" className="text-sm font-semibold text-content">
          {t('chatBridge.heading')}
        </h2>
        <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-faint">
          {t('chatBridge.lead')}
        </p>
      </div>
      {settings.isError ? (
        <InlineError>{messageOf(settings.error, t('chatBridge.failed'))}</InlineError>
      ) : null}
      {settings.isPending ? (
        <p className="text-xs text-faint">{t('chatBridge.loading')}</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {CHAT_PROVIDERS.map((provider) => {
            const bridge = bridges.find((b) => b.provider === provider) ?? null;
            return (
              <Connection
                key={provider}
                workspaceId={workspaceId}
                provider={provider}
                bridge={bridge}
                boards={boards}
                onChange={refresh}
              />
            );
          })}
        </div>
      )}
      <ChatFeeds
        workspaceId={workspaceId}
        feeds={settings.data?.feeds ?? []}
        boards={boards}
        onChange={refresh}
      />
      <ChatSetupSteps />
    </section>
  );
}
