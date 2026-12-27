'use client';

import { contracts, WEBHOOK_EVENT_NAMES, type WebhookEvent } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * Outgoing webhooks (C7), for admins: an https address and the events it
 * wants, its secret shown once, and each webhook's delivery log. Payloads
 * carry ids, never words; see How it works for checking a signature.
 */

const EVENT_TEXT: Record<WebhookEvent, MessageKey> = {
  'issue.created': 'webhooks.event.issueCreated',
  'issue.updated': 'webhooks.event.issueUpdated',
  'issue.status_changed': 'webhooks.event.issueMoved',
  'issue.deleted': 'webhooks.event.issueDeleted',
  'comment.created': 'webhooks.event.commentCreated',
  'project.created': 'webhooks.event.boardCreated',
  'document.created': 'webhooks.event.documentCreated',
  'meeting.created': 'webhooks.event.meetingCreated',
  'member.joined': 'webhooks.event.memberJoined',
  'member.removed': 'webhooks.event.memberRemoved',
  'decision.proposed': 'webhooks.event.decisionProposed',
  'decision.edited': 'webhooks.event.decisionEdited',
  'decision.decided': 'webhooks.event.decisionDecided',
  'decision.superseded': 'webhooks.event.decisionSuperseded',
  'decision.reversed': 'webhooks.event.decisionReversed',
  'decision.source_added': 'webhooks.event.decisionSourceAdded',
};

/** An event as words, or as the server named it when this page does not know it. */
const eventWords = (event: string, t: (key: MessageKey) => string): string =>
  Object.hasOwn(EVENT_TEXT, event) ? t(EVENT_TEXT[event as WebhookEvent]) : event;

const FIELD =
  'w-full rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** A delivery's state as words, not as the value stored for it. */
const DELIVERY_STATES = {
  pending: 'webhooks.state.pending',
  delivered: 'webhooks.state.delivered',
  failed: 'webhooks.state.failed',
  skipped: 'webhooks.state.skipped',
} as const satisfies Record<string, MessageKey>;

/** The server's reason, or a plain one in the reader's language. */
const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;

function Deliveries({ workspaceId, webhookId }: { workspaceId: string; webhookId: string }) {
  const { t, plural } = useT();
  const log = useQuery({
    queryKey: ['webhook-deliveries', webhookId],
    queryFn: () => call(contracts['webhooks.deliveries'], { params: { workspaceId, webhookId } }),
  });
  const rows = log.data?.deliveries ?? [];
  if (log.isPending) return <p className="mt-2 text-xs text-faint">{t('automations.loading')}</p>;
  if (rows.length === 0)
    return <p className="mt-2 text-xs text-faint">{t('webhooks.nothingSent')}</p>;
  return (
    <ul className="mt-2 space-y-1 text-xs">
      {rows.map((d) => (
        <li key={d.id} className="flex flex-wrap gap-x-2 text-muted">
          <span className="text-faint" title={d.eventType}>
            {eventWords(d.eventType, t)}
          </span>
          <span className={d.status === 'failed' ? 'text-danger-soft' : 'text-content'}>
            {t(DELIVERY_STATES[d.status])}
          </span>
          <span>
            {plural('webhooks.tries', d.attempts, { count: String(d.attempts) })}
            {d.lastStatusCode ? t('webhooks.answered', { code: String(d.lastStatusCode) }) : ''}
          </span>
          {d.lastError ? <span className="text-faint">{d.lastError}</span> : null}
        </li>
      ))}
    </ul>
  );
}

function NewWebhook({ workspaceId, onMade }: { workspaceId: string; onMade: () => void }) {
  const { t } = useT();
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<WebhookEvent[]>(['issue.created']);
  const [secret, setSecret] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () =>
      call(contracts['webhooks.create'], { params: { workspaceId }, body: { url, events } }),
    onSuccess: (made) => {
      setSecret(made.secret);
      setUrl('');
      onMade();
    },
  });
  const toggle = (event: WebhookEvent) =>
    setEvents((list) =>
      list.includes(event) ? list.filter((e) => e !== event) : [...list, event],
    );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-xl border border-line bg-raised p-4"
      aria-labelledby="new-webhook"
    >
      <h3 id="new-webhook" className="text-sm font-semibold text-content">
        {t('webhooks.new')}
      </h3>
      <label className="block text-xs text-faint">
        {t('webhooks.address')}
        <input
          className={`${FIELD} mt-1`}
          required
          // The keyboard for an address, which a phone does not capitalise or correct.
          type="url"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="https://example.com/robis-hook"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <fieldset>
        <legend className="text-xs text-faint">{t('webhooks.sendWhen')}</legend>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {WEBHOOK_EVENT_NAMES.map((event) => (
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
      <Button type="submit" variant="primary" disabled={create.isPending || events.length === 0}>
        {create.isPending ? t('webhooks.adding') : t('webhooks.add')}
      </Button>
      {create.error ? (
        <InlineError>{messageOf(create.error, t('automations.failed'))}</InlineError>
      ) : null}
      {secret ? (
        <div
          role="status"
          className="rounded-md border border-accent-soft/40 bg-accent/10 p-3 text-xs"
        >
          <p className="text-content">{t('webhooks.secretOnce')}</p>
          <code className="mt-1 block break-all font-mono text-content">{secret}</code>
          <Button
            size="sm"
            className="mt-2"
            onClick={() => void navigator.clipboard.writeText(secret)}
          >
            {t('webhooks.copy')}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

export function WebhooksPanel({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const key = ['webhooks', workspaceId];
  const list = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['webhooks.list'], { params: { workspaceId } }),
  });
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const update = useMutation({
    mutationFn: ({ webhookId, enabled }: { webhookId: string; enabled: boolean }) =>
      call(contracts['webhooks.update'], { params: { workspaceId, webhookId }, body: { enabled } }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (webhookId: string) =>
      call(contracts['webhooks.delete'], { params: { workspaceId, webhookId } }),
    onSuccess: refresh,
  });
  const [open, setOpen] = useState<string | null>(null);
  const rows = list.data?.webhooks ?? [];

  return (
    <section aria-labelledby="webhooks-heading" className="space-y-4">
      <div>
        <h2 id="webhooks-heading" className="text-sm font-semibold text-content">
          {t('webhooks.heading')}
        </h2>
        <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-faint">{t('webhooks.lead')}</p>
      </div>
      {list.isError || update.error || remove.error ? (
        <InlineError>
          {messageOf(list.error ?? update.error ?? remove.error, t('automations.failed'))}
        </InlineError>
      ) : null}
      {rows.length > 0 ? (
        <ul className="space-y-2.5">
          {rows.map((hook) => (
            <li key={hook.id} className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 truncate font-mono text-xs text-content">{hook.url}</span>
                <span className="flex items-center gap-2">
                  <span className="text-xs text-faint">
                    {hook.enabled ? t('webhooks.on') : t('webhooks.off')}
                  </span>
                  <Button
                    size="sm"
                    aria-label={t(hook.enabled ? 'webhooks.turnOffTo' : 'webhooks.turnOnTo', {
                      host: new URL(hook.url).host,
                    })}
                    onClick={() => update.mutate({ webhookId: hook.id, enabled: !hook.enabled })}
                  >
                    {hook.enabled ? t('automations.turnOff') : t('automations.turnOn')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setOpen(open === hook.id ? null : hook.id)}
                  >
                    {open === hook.id ? t('webhooks.hideLog') : t('webhooks.log')}
                  </Button>
                  <DeleteButton
                    allowed
                    kind="webhook"
                    name={hook.url}
                    cascade={t('webhooks.cascade')}
                    onConfirm={() => remove.mutateAsync(hook.id)}
                  />
                </span>
              </div>
              <p className="mt-1 text-xs text-faint">
                {hook.events.map((e) => eventWords(e, t)).join(', ')}
              </p>
              {open === hook.id ? (
                <Deliveries workspaceId={workspaceId} webhookId={hook.id} />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <NewWebhook workspaceId={workspaceId} onMade={() => void refresh()} />
    </section>
  );
}
