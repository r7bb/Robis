'use client';

import { contracts, HANDOFF_INSTRUCTIONS_MAX } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { ConnectAgentPanel } from './connect-agent.tsx';
import { isOpen, useHandoffs } from './use-handoffs.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content placeholder:text-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** An admin adds a coding agent from here; its token is shown once, in the connect panel. */
function AddAgent({
  workspaceId,
  onAdded,
}: {
  workspaceId: string;
  onAdded: (agentId: string, secret: string) => void;
}) {
  const { t } = useT();
  const nameId = useId();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const add = useMutation({
    mutationFn: () =>
      call(contracts['agents.create'], {
        params: { workspaceId },
        body: { name: name.trim(), role: 'MEMBER', tokenLabel: t('handoff.tokenLabel') },
      }),
    onSuccess: ({ agent, token }) => {
      setName('');
      queryClient.invalidateQueries({ queryKey: ['handoffs', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['members', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['agents', workspaceId] });
      onAdded(agent.id, token.secret);
    },
  });
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) add.mutate();
  }
  return (
    <form onSubmit={onSubmit} className="space-y-1.5">
      <label htmlFor={nameId} className="block text-xs font-medium text-content">
        {t('handoff.addAgent')}
      </label>
      <div className="flex gap-2">
        <input
          id={nameId}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          placeholder={t('handoff.addAgentPlaceholder')}
          className={FIELD}
        />
        <Button type="submit" disabled={add.isPending || !name.trim()}>
          {add.isPending ? t('agents.adding') : t('agents.add')}
        </Button>
      </div>
      {add.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(add.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}

type Translate = ReturnType<typeof useT>['t'];

/** An agent in the picker: its name, handle and who added it (or that it is for admins alone). */
function agentLabel(
  t: Translate,
  agent: { name: string; username: string; ownerName: string | null },
): string {
  const named = { name: agent.name, username: agent.username };
  return agent.ownerName
    ? t('handoff.agentOwned', { ...named, owner: agent.ownerName })
    : t('handoff.agentNoOwner', named);
}

/**
 * The dialog: choose one of the agents you may hand work to (or, for an
 * admin, add one), add instructions if you like, and hand the issue over. Below it,
 * how to connect your own coding agent, which then picks the work up.
 */
function HandoffDialog({
  workspaceId,
  issueId,
  canManageAgents,
  onClose,
}: {
  workspaceId: string;
  issueId: string;
  canManageAgents: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const instructionsId = useId();
  const pickerId = useId();
  const handoffs = useHandoffs(workspaceId, issueId);
  const agents = handoffs.data?.agents ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const [instructions, setInstructions] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const agentId = chosen ?? agents[0]?.id ?? null;

  const hand = useMutation({
    mutationFn: (to: string) =>
      call(contracts['handoffs.create'], {
        params: { workspaceId, issueId },
        body: {
          agentId: to,
          ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['handoffs', workspaceId, issueId] });
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
      // With a token just shown, stay open so it can be copied first.
      if (!secret) onClose();
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (agentId) hand.mutate(agentId);
  }

  return (
    <ToolDialog title={t('handoff.title')} onClose={onClose} width="w-[min(34rem,calc(100%-2rem))]">
      <p className="text-pretty text-sm text-muted">{t('handoff.lead')}</p>
      {hand.isSuccess ? (
        <p role="status" className="text-sm text-content">
          {t('handoff.handed')}
        </p>
      ) : agents.length > 0 ? (
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor={pickerId} className="block text-xs font-medium text-content">
              {t('handoff.which')}
            </label>
            <select
              id={pickerId}
              value={agentId ?? ''}
              onChange={(event) => setChosen(event.target.value)}
              className={FIELD}
            >
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agentLabel(t, agent)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor={instructionsId} className="block text-xs font-medium text-content">
              {t('handoff.instructions')}
            </label>
            <textarea
              id={instructionsId}
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
              maxLength={HANDOFF_INSTRUCTIONS_MAX}
              rows={4}
              placeholder={t('handoff.instructionsPlaceholder')}
              className={`${FIELD} resize-y`}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t('handoff.notNow')}
            </Button>
            <Button type="submit" variant="primary" disabled={hand.isPending || !agentId}>
              {hand.isPending ? t('handoff.handing') : t('handoff.handOver')}
            </Button>
          </div>
          {hand.isError ? (
            <p role="alert" className="text-xs text-danger-soft">
              {(hand.error as Error).message}
            </p>
          ) : null}
        </form>
      ) : handoffs.isPending ? null : (
        <p className="text-pretty text-sm text-content">
          {canManageAgents ? t('handoff.noAgentsAdmin') : t('handoff.noAgents')}
        </p>
      )}
      {canManageAgents && !hand.isSuccess ? (
        <AddAgent
          workspaceId={workspaceId}
          onAdded={(id, issued) => {
            setChosen(id);
            setSecret(issued);
          }}
        />
      ) : null}
      <details open={secret !== null} className="group rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer select-none text-sm font-medium text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
          {t('handoff.connect.title')}
        </summary>
        <div className="mt-2">
          <ConnectAgentPanel
            workspaceId={workspaceId}
            token={secret}
            onForgetToken={() => setSecret(null)}
          />
        </div>
      </details>
    </ToolDialog>
  );
}

/**
 * Hand to agent, beside the issue's other actions, for whoever may change
 * it, while it is not already with one (the strip above the issue has
 * Cancel then).
 */
export function HandToAgent({
  workspaceId,
  issueId,
  canEdit,
  canManageAgents,
}: {
  workspaceId: string;
  issueId: string;
  canEdit: boolean;
  canManageAgents: boolean;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const handoffs = useHandoffs(workspaceId, issueId);
  const latest = handoffs.data?.handoffs[0];
  if (!canEdit) return null;
  // The dialog stays while open, so a token just shown is not lost when the hand-off lands.
  const withAgent = latest !== undefined && isOpen(latest.status);
  return (
    <>
      {withAgent ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={t('handoff.title')}
          className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('handoff.action')}
        </button>
      )}
      {open ? (
        <HandoffDialog
          workspaceId={workspaceId}
          issueId={issueId}
          canManageAgents={canManageAgents}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
