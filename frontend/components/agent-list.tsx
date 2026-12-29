'use client';

import {
  AGENT_ROLES,
  type AgentRole,
  contracts,
  type ResponseOf,
  socialExtrasOn,
  WORKFLOW_CATALOGUE,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { ConnectAgentPanel } from '../features/handoffs/connect-agent.tsx';
import { call } from '../lib/api.ts';
import { formatDate } from '../lib/i18n/format.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { roleLabel } from '../lib/role-label.ts';
import { workspaceQuery } from '../lib/workspace-query.ts';
import { DeleteButton } from './delete-button.tsx';
import { EmptyView } from './empty-view.tsx';
import { Avatar } from './ui/avatar.tsx';
import { AgentBadge, RoleBadge } from './ui/primitives.tsx';

type Agent = ResponseOf<(typeof contracts)['agents.list']>['agents'][number];
type Issued = { agentName: string; label: string; secret: string };

/**
 * A workspace's agents, for its admins (B5): add one as a member or a
 * guest, give it tokens, revoke them, remove it. A token's secret is shown
 * once, here, and kept nowhere: not in this page's cache, not on the
 * server, which holds only its hash. The API refuses all of this to anyone
 * who is not an admin; this panel only appears for those who may use it.
 */
export function AgentList({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const key = ['agents', workspaceId] as const;
  const [name, setName] = useState('');
  const [role, setRole] = useState<AgentRole>('MEMBER');
  const [triage, setTriage] = useState(false);
  const [shots, setShots] = useState(false);
  const [pictures, setPictures] = useState(false);
  const [summaries, setSummaries] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [copied, setCopied] = useState(false);
  /** The token whose revocation is waiting for a second click. */
  const [confirming, setConfirming] = useState<string | null>(null);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ['members', workspaceId] });
  };
  const show = (next: Issued) => {
    setIssued(next);
    setCopied(false);
  };

  const agents = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['agents.list'], { params: { workspaceId } }),
  });
  // Different shots and the picture a day are Social extras (X6): offered only with the pack on.
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const extras = workspace.data ? socialExtrasOn(workspace.data.workspace.socialExtras) : false;

  const create = useMutation({
    mutationFn: () =>
      call(contracts['agents.create'], {
        params: { workspaceId },
        body: {
          name: name.trim(),
          role,
          triage,
          summaries: triage && summaries,
          shots: extras && shots,
          pictures: extras && pictures,
        },
      }),
    onSuccess: ({ agent, token }) => {
      setName('');
      setTriage(false);
      setSummaries(false);
      show({ agentName: agent.name, label: token.label, secret: token.secret });
      refresh();
    },
  });

  const issue = useMutation({
    mutationFn: (agent: Agent) =>
      call(contracts['agents.issueToken'], {
        params: { workspaceId, agentId: agent.id },
        body: { label: `Token ${agent.tokens.length + 1}` },
      }).then(({ token }) => ({ agent, token })),
    onSuccess: ({ agent, token }) => {
      show({ agentName: agent.name, label: token.label, secret: token.secret });
      refresh();
    },
  });

  const revoke = useMutation({
    mutationFn: ({ agentId, tokenId }: { agentId: string; tokenId: string }) =>
      call(contracts['agents.revokeToken'], { params: { workspaceId, agentId, tokenId } }),
    onSuccess: () => {
      setConfirming(null);
      refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (agentId: string) =>
      call(contracts['agents.remove'], { params: { workspaceId, agentId } }),
    onSuccess: refresh,
  });

  // Renaming in place: the agent keeps its username, tokens and history.
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      call(contracts['agents.rename'], {
        params: { workspaceId, agentId: id },
        body: { name: name.trim() },
      }),
    onSuccess: () => {
      setRenaming(null);
      refresh();
    },
  });

  async function copy() {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.secret);
      setCopied(true);
    } catch {
      // Clipboard refused (an insecure origin, say): the token is selectable.
      setCopied(false);
    }
  }

  function onCreate(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) create.mutate();
  }

  const error = create.error ?? issue.error ?? revoke.error ?? remove.error;
  const list = agents.data?.agents ?? [];

  return (
    <section aria-labelledby={`agents-heading-${workspaceId}`}>
      <h2 id={`agents-heading-${workspaceId}`} className="text-sm font-semibold text-content">
        {t('agents.title')}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted">{t('agents.lead')}</p>
      <Link
        href={`/workspaces/${workspaceId}/agents`}
        className="mt-1 inline-block text-sm text-accent-soft hover:underline"
      >
        {t('agents.seeWhat')}
      </Link>

      {/* Top to bottom: name and role, what it does, then the button. */}
      <form onSubmit={onCreate} className="mt-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            type="text"
            name="agent-name"
            autoComplete="off"
            maxLength={60}
            placeholder={t('agents.namePlaceholder')}
            aria-label={t('agents.name')}
            data-agent-name
            className="min-w-48 flex-1 rounded-md border border-line bg-raised px-3 py-2 text-sm outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
          />
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as AgentRole)}
            aria-label={t('agents.role')}
            className="rounded-md border border-line bg-raised px-2 py-2 text-sm text-muted outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {AGENT_ROLES.map((candidate) => (
              <option key={candidate} value={candidate}>
                {roleLabel(candidate, locale)}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-xs font-medium text-muted">
            {t('agents.whatItDoes')}
          </legend>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={triage}
              onChange={(event) => setTriage(event.target.checked)}
              className="accent-[rgb(var(--accent))]"
            />
            {t('agents.triages')}
          </label>
          {triage && (
            <label
              className="ml-6 flex items-center gap-2 text-sm text-muted"
              title={t('agents.summaryTitle')}
            >
              <input
                type="checkbox"
                checked={summaries}
                onChange={(event) => setSummaries(event.target.checked)}
                className="accent-[rgb(var(--accent))]"
              />
              {t('agents.summary')}
            </label>
          )}
          {extras ? (
            <>
              <label className="flex items-center gap-2 text-sm text-muted">
                <input
                  type="checkbox"
                  checked={shots}
                  onChange={(event) => setShots(event.target.checked)}
                  className="accent-[rgb(var(--accent))]"
                />
                {t('agents.shots')}
              </label>
              <label
                className="flex items-center gap-2 text-sm text-muted"
                title={t('agents.picturesTitle')}
              >
                <input
                  type="checkbox"
                  checked={pictures}
                  onChange={(event) => setPictures(event.target.checked)}
                  className="accent-[rgb(var(--accent))]"
                />
                {t('agents.pictures')}
              </label>
            </>
          ) : workspace.data ? (
            <p className="text-xs text-faint">{t('agents.socialExtrasOff')}</p>
          ) : null}
        </fieldset>
        <button
          type="submit"
          disabled={create.isPending || !name.trim()}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
        >
          {create.isPending ? t('agents.adding') : t('agents.add')}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {(error as Error).message}
        </p>
      )}

      {issued && (
        <div
          role="status"
          className="mt-3 rounded-lg border border-accent/40 bg-accent/10 p-4 text-sm"
        >
          <p className="text-content">
            {t('agents.issued', { label: issued.label, name: issued.agentName })}
          </p>
          <code
            translate="no"
            className="mt-2 block select-all break-all rounded-md bg-surface px-3 py-2 font-mono text-xs text-content"
          >
            {issued.secret}
          </code>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={copy}
              className="rounded-md border border-line px-3 py-1.5 text-xs text-content transition hover:bg-surface active:scale-[0.98]"
            >
              {copied ? t('agents.copied') : t('agents.copy')}
            </button>
            <button
              type="button"
              onClick={() => setIssued(null)}
              className="rounded-md px-3 py-1.5 text-xs text-muted transition hover:text-content"
            >
              {t('agents.done')}
            </button>
          </div>
        </div>
      )}

      {/* How a person's own coding agent reaches this workspace, with a token just made filled in. */}
      <details className="mt-3 rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer select-none text-sm font-medium text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
          {t('handoff.connect.title')}
        </summary>
        <div className="mt-2">
          <ConnectAgentPanel
            workspaceId={workspaceId}
            token={issued?.secret ?? null}
            onForgetToken={() => setIssued(null)}
          />
        </div>
      </details>

      {list.length === 0 && agents.isSuccess && (
        <div className="mt-3 -mx-2">
          <EmptyView view="agents" compact />
        </div>
      )}

      <ul className="mt-3 space-y-3 empty:hidden">
        {list.map((agent) => {
          const live = agent.tokens.filter((token) => !token.revokedAt && !token.expiresAt);
          return (
            <li key={agent.id} className="rounded-lg border border-line bg-raised px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={agent.name} seed={agent.id} avatar={agent.avatar} size="md" />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      {renaming?.id === agent.id ? (
                        <form
                          className="flex items-center gap-1.5"
                          onSubmit={(event) => {
                            event.preventDefault();
                            if (renaming.name.trim()) rename.mutate(renaming);
                          }}
                        >
                          <input
                            aria-label={t('agents.newName', { name: agent.name })}
                            value={renaming.name}
                            maxLength={60}
                            onChange={(event) =>
                              setRenaming({ id: agent.id, name: event.target.value })
                            }
                            onKeyDown={(event) => event.key === 'Escape' && setRenaming(null)}
                            className="w-36 rounded-md border border-line bg-surface px-2 py-0.5 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
                          />
                          <button
                            type="submit"
                            disabled={rename.isPending}
                            className="text-xs text-accent-soft hover:underline"
                          >
                            {t('agents.save')}
                          </button>
                        </form>
                      ) : (
                        <span className="text-sm text-content">{agent.name}</span>
                      )}
                      <AgentBadge />
                      <RoleBadge role={agent.role} locale={locale} />
                    </span>
                    {agent.triage && (
                      <span className="block text-xs text-muted">
                        {agent.summaries ? t('agents.triagesWithSummary') : t('agents.triages')}
                      </span>
                    )}
                    {agent.workflow && (
                      <span className="block text-xs text-muted">
                        {t('agents.runsWorkflow', {
                          name: WORKFLOW_CATALOGUE[agent.workflow].name,
                        })}
                      </span>
                    )}
                    {agent.shots && (
                      <span className="block text-xs text-muted">{t('agents.postsShots')}</span>
                    )}
                    {agent.pictures && (
                      <span className="block text-xs text-muted">{t('agents.postsPictures')}</span>
                    )}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRenaming({ id: agent.id, name: agent.name })}
                    aria-label={t('agents.renameLabel', { name: agent.name })}
                    className="rounded-md px-2 py-1 text-xs text-muted transition hover:text-content"
                  >
                    {t('agents.rename')}
                  </button>
                  {agent.workflow ? null : (
                    <button
                      type="button"
                      onClick={() => issue.mutate(agent)}
                      disabled={issue.isPending}
                      className="rounded-md border border-line px-3 py-1 text-xs text-content transition hover:bg-surface active:scale-[0.98] disabled:opacity-50"
                    >
                      {t('agents.newToken')}
                    </button>
                  )}
                  <DeleteButton
                    kind="agent"
                    name={agent.name}
                    cascade={t('agents.cascade')}
                    onConfirm={() => remove.mutateAsync(agent.id)}
                    className="-my-1"
                  />
                </span>
              </div>

              <ul className="mt-2 space-y-1 text-xs text-muted empty:hidden">
                {live.map((token) => (
                  <li key={token.id} className="flex items-center justify-between gap-3">
                    <span>
                      {token.label}
                      {' · '}
                      {token.lastUsedAt
                        ? t('agents.lastUsed', { date: formatDate(token.lastUsedAt) })
                        : t('agents.notUsed')}
                    </span>
                    {confirming === token.id ? (
                      <span className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => revoke.mutate({ agentId: agent.id, tokenId: token.id })}
                          disabled={revoke.isPending}
                          className="font-medium text-danger-soft transition hover:underline disabled:opacity-50"
                        >
                          {revoke.isPending ? t('agents.revoking') : t('agents.revokeForGood')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirming(null)}
                          className="text-muted transition hover:text-content"
                        >
                          {t('agents.keep')}
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirming(token.id)}
                        aria-label={t('agents.revokeLabel', {
                          label: token.label,
                          name: agent.name,
                        })}
                        className="text-danger-soft transition hover:underline"
                      >
                        {t('agents.revoke')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
