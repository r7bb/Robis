'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Button, InlineError } from '../../../components/ui/primitives.tsx';
import { ApiError, call } from '../../../lib/api.ts';
import { localToday } from '../../../lib/due-date.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from '../../board/board-classes.ts';
import { ToolDialog } from '../../board/tool-dialog.tsx';
import { AttendeePicker, INPUT, toggled } from '../../meetings/meeting-form-parts.tsx';
import { useConfirmAction, useConfirmRound } from './use-confirmations.ts';

type Ids = { workspaceId: string; documentId: string };

/**
 * Whether the reader may ask people to confirm this document now: they
 * may edit it, it is published, they may manage rounds and none is open.
 * Shares the section's query, so the page asks once.
 */
function useMayAsk(ids: Ids, canEdit: boolean, draft: boolean): boolean {
  const answer = useConfirmRound(ids, canEdit && !draft);
  const round = answer.data?.round;
  return Boolean(answer.data?.canManage) && (!round || round.closedAt !== null);
}

/**
 * Ask people to confirm…, under a document's More: opens the ask in a
 * dialog. Draws nothing, and so takes no place in the menu, where the
 * reader may not ask now.
 */
export function AskConfirmChoice({
  canEdit,
  draft,
  ...ids
}: Ids & { canEdit: boolean; draft: boolean }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const mayAsk = useMayAsk(ids, canEdit, draft);
  if (!mayAsk && !open) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-doc-confirm-ask=""
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('docConfirm.ask')}
      </button>
      {open ? (
        <ToolDialog title={t('docConfirm.askTitle')} onClose={() => setOpen(false)}>
          <AskForm {...ids} onDone={() => setOpen(false)} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function failure(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : fallback;
}

/** Everyone, or chosen people (guests among them), and a due day if wanted. */
function AskForm({ workspaceId, documentId, onDone }: Ids & { onDone: () => void }) {
  const { t } = useT();
  const [everyone, setEveryone] = useState(true);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [dueOn, setDueOn] = useState('');
  const [tried, setTried] = useState(false);
  const ask = useConfirmAction({ workspaceId, documentId });
  const nobody = !everyone && chosen.size === 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (ask.isPending || nobody) return;
    const body = everyone
      ? { everyone: true, dueOn: dueOn || null }
      : { userIds: [...chosen], dueOn: dueOn || null };
    ask.mutate({ kind: 'ask', body }, { onSuccess: onDone });
  }

  const error = failure(ask.error, t('docConfirm.failed'));
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <p className="text-xs text-muted">{t('docConfirm.askLead')}</p>
      <Audience everyone={everyone} onChange={setEveryone} />
      {everyone ? null : (
        <ChosenPeople
          workspaceId={workspaceId}
          chosen={chosen}
          onToggle={(userId) => setChosen((current) => toggled(current, userId))}
        />
      )}
      {tried && nobody ? <InlineError>{t('docConfirm.pickSomeone')}</InlineError> : null}
      <DueDay value={dueOn} onChange={setDueOn} />
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex justify-end gap-2 border-t border-line/60 pt-3">
        <Button variant="ghost" onClick={onDone}>
          {t('docConfirm.cancel')}
        </Button>
        <Button type="submit" variant="primary" disabled={ask.isPending}>
          {ask.isPending ? t('docConfirm.sending') : t('docConfirm.send')}
        </Button>
      </div>
    </form>
  );
}

function Audience({
  everyone,
  onChange,
}: {
  everyone: boolean;
  onChange: (everyone: boolean) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-xs font-medium text-muted">{t('docConfirm.who')}</legend>
      <AudienceChoice checked={everyone} onPick={() => onChange(true)}>
        <span className="block text-sm text-content">{t('docConfirm.everyone')}</span>
        <span className="block text-xs text-faint">{t('docConfirm.everyoneHelp')}</span>
      </AudienceChoice>
      <AudienceChoice checked={!everyone} onPick={() => onChange(false)}>
        <span className="block text-sm text-content">{t('docConfirm.chosen')}</span>
      </AudienceChoice>
    </fieldset>
  );
}

/** The workspace's people to choose from, guests among them; never an agent, who cannot confirm. */
function ChosenPeople({
  workspaceId,
  chosen,
  onToggle,
}: {
  workspaceId: string;
  chosen: ReadonlySet<string>;
  onToggle: (userId: string) => void;
}) {
  const { t } = useT();
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  return (
    <AttendeePicker
      legend={t('docConfirm.people')}
      members={(members.data?.members ?? []).filter((member) => member.kind !== 'agent')}
      currentUserId={null}
      chosen={chosen}
      onToggle={onToggle}
    />
  );
}

function DueDay({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const { t } = useT();
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-muted">
        {t('docConfirm.due')}
      </label>
      <input
        id={id}
        type="date"
        min={localToday()}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${INPUT} max-w-[12rem]`}
      />
    </div>
  );
}

function AudienceChoice({
  checked,
  onPick,
  children,
}: {
  checked: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-6 cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-content/5">
      <input
        type="radio"
        name="doc-confirm-audience"
        checked={checked}
        onChange={onPick}
        className="mt-1 accent-accent"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}
