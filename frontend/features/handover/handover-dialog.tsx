'use client';

import { contracts, HANDOVER_NOTE_MAX, type Holdings } from '@robis/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { dayLine } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { formatExact } from '../../lib/time.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import {
  type Choice,
  type Choices,
  choose,
  chooseAll,
  type HandoverKey,
  HOLDING_KINDS,
  type HoldingKind,
  handoverBody,
  handoverKeyFor,
  handoverOwed,
  heldCount,
  KEEP,
  NO_CHOICES,
  NOBODY,
} from './handover-model.ts';

/**
 * Before someone leaves, or an admin removes them: what they hold, each
 * piece handed to a teammate or to nobody in one step, and a short note for
 * the team's feed. Every piece starts as it is, so leaving straight away
 * is one press; nothing here is required.
 */

const SELECT =
  'min-h-10 w-full rounded-md border border-line bg-surface px-2 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:w-48';

type Teammate = { userId: string; name: string };
export type HandoverMode = 'leave' | 'remove';

const HEADINGS: Record<HoldingKind, MessageKey> = {
  issues: 'handover.issues',
  decisions: 'handover.decisions',
  meetings: 'handover.meetings',
};

function ChoiceSelect({
  value,
  onChange,
  teammates,
  label,
}: {
  value: Choice;
  onChange: (next: Choice) => void;
  teammates: readonly Teammate[];
  label: string;
}) {
  const { t } = useT();
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      className={SELECT}
    >
      <option value={KEEP}>{t('handover.keep')}</option>
      <option value={NOBODY}>{t('handover.nobody')}</option>
      {teammates.map((person) => (
        <option key={person.userId} value={person.userId}>
          {person.name}
        </option>
      ))}
    </select>
  );
}

/** One piece held: what it is, and who takes it. */
function pieceLine(
  kind: HoldingKind,
  holdings: Holdings,
  id: string,
  t: ReturnType<typeof useT>['t'],
) {
  if (kind === 'issues') {
    const issue = holdings.issues.find((one) => one.id === id)!;
    return { title: `${issue.key} ${issue.title}`, detail: issue.boardName };
  }
  if (kind === 'decisions') {
    const decision = holdings.decisions.find((one) => one.id === id)!;
    return {
      title: `${decision.key} ${decision.title}`,
      detail: t('handover.revisitOn', { day: dayLine(decision.revisitOn) }),
    };
  }
  const meeting = holdings.meetings.find((one) => one.id === id)!;
  return { title: meeting.title, detail: formatExact(meeting.nextStartsAt) };
}

function Pieces({
  holdings,
  choices,
  onChoose,
  teammates,
}: {
  holdings: Holdings;
  choices: Choices;
  onChoose: (kind: HoldingKind, id: string, choice: Choice) => void;
  teammates: readonly Teammate[];
}) {
  const { t } = useT();
  return (
    <>
      {HOLDING_KINDS.filter((kind) => holdings[kind].length > 0).map((kind) => (
        <section key={kind} aria-label={t(HEADINGS[kind])} className="mt-4">
          <h3 className="text-xs font-medium text-muted">
            {t(HEADINGS[kind])} ({holdings[kind].length})
          </h3>
          <ul className="mt-1.5 divide-y divide-line/60">
            {holdings[kind].map(({ id }) => {
              const { title, detail } = pieceLine(kind, holdings, id, t);
              return (
                <li key={id} className="flex flex-col gap-1.5 py-2 sm:flex-row sm:items-center">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-content">{title}</span>
                    <span className="block text-xs text-muted">{detail}</span>
                  </span>
                  <ChoiceSelect
                    value={choices[kind][id] ?? KEEP}
                    onChange={(choice) => onChoose(kind, id, choice)}
                    teammates={teammates}
                    label={t('handover.whoTakes', { what: title })}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

function NoteField({ note, onChange }: { note: string; onChange: (next: string) => void }) {
  const { t } = useT();
  const id = useId();
  return (
    <div className="mt-5">
      <label htmlFor={id} className="text-xs font-medium text-muted">
        {t('handover.note')}
      </label>
      <textarea
        id={id}
        value={note}
        onChange={(event) => onChange(event.target.value)}
        maxLength={HANDOVER_NOTE_MAX}
        rows={4}
        aria-describedby={`${id}-hint`}
        className="mt-1.5 w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
        placeholder={t('handover.notePlaceholder')}
      />
      <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
        {t('handover.noteHint', { left: HANDOVER_NOTE_MAX - note.length })}
      </p>
    </div>
  );
}

function HoldingsBody({
  holdings,
  teammates,
  choices,
  setChoices,
  note,
  setNote,
}: {
  holdings: Holdings;
  teammates: readonly Teammate[];
  choices: Choices;
  setChoices: (next: Choices) => void;
  note: string;
  setNote: (next: string) => void;
}) {
  const { t } = useT();
  return (
    <>
      {heldCount(holdings) === 0 ? (
        <p className="mt-3 text-sm text-muted">{t('handover.nothingHeld')}</p>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <span className="flex-1 text-sm text-content">{t('handover.giveAll')}</span>
            <ChoiceSelect
              value={KEEP}
              onChange={(choice) => setChoices(chooseAll(holdings, choice))}
              teammates={teammates}
              label={t('handover.giveAll')}
            />
          </div>
          <Pieces
            holdings={holdings}
            choices={choices}
            onChoose={(kind, id, choice) => setChoices(choose(choices, kind, id, choice))}
            teammates={teammates}
          />
        </>
      )}
      <p className="mt-4 text-xs text-muted">{t('handover.documents')}</p>
      {holdings.mayWriteNote ? <NoteField note={note} onChange={setNote} /> : null}
    </>
  );
}

const CONFIRM_KEYS: Record<HandoverMode, { handing: MessageKey; plain: MessageKey }> = {
  leave: { handing: 'handover.handAndLeave', plain: 'handover.leave' },
  remove: { handing: 'handover.handAndRemove', plain: 'handover.remove' },
};

/**
 * Hand on what was chosen, then leave or remove. The handover is remembered
 * once it has gone through, so a retry after leaving or removing failed goes
 * straight to that and never posts the note twice; it is also sent with one
 * Idempotency-Key per set of choices, so the server answers a resent request
 * from the first.
 */
function useHandOverThenGo({
  workspaceId,
  subject,
  mode,
  body,
  onDone,
}: {
  workspaceId: string;
  subject: { userId: string };
  mode: HandoverMode;
  body: ReturnType<typeof handoverBody>;
  onDone: () => void;
}) {
  const [handedOn, setHandedOn] = useState(false);
  const handoverKey = useRef<HandoverKey | null>(null);
  const handing = handoverOwed(body, handedOn);
  const go = useMutation({
    mutationFn: async () => {
      if (handing) {
        handoverKey.current = handoverKeyFor(handoverKey.current, body, () => crypto.randomUUID());
        await call(contracts['members.handover'], {
          params: { workspaceId, userId: subject.userId },
          body,
          headers: { 'idempotency-key': handoverKey.current.key },
        });
        setHandedOn(true);
      }
      if (mode === 'leave') await call(contracts['members.leave'], { params: { workspaceId } });
      else
        await call(contracts['members.remove'], {
          params: { workspaceId, userId: subject.userId },
        });
    },
    onSuccess: onDone,
  });
  return { go, handing, handedOn };
}

export function HandoverDialog({
  workspaceId,
  subject,
  mode,
  teammates,
  onClose,
  onDone,
}: {
  workspaceId: string;
  subject: { userId: string; name: string };
  mode: HandoverMode;
  teammates: readonly Teammate[];
  onClose: () => void;
  /** Once they have left or been removed. */
  onDone: () => void;
}) {
  const { t } = useT();
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const [choices, setChoices] = useState<Choices>(NO_CHOICES);
  const [note, setNote] = useState('');
  const holdings = useQuery({
    queryKey: ['holdings', workspaceId, subject.userId],
    queryFn: () =>
      call(contracts['members.holdings'], { params: { workspaceId, userId: subject.userId } }),
  });
  const body = handoverBody(choices, note);
  const { go, handing, handedOn } = useHandOverThenGo({ workspaceId, subject, mode, body, onDone });
  const confirmKey = CONFIRM_KEYS[mode][handing ? 'handing' : 'plain'];

  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="palette m-0 mx-auto mt-[8vh] max-h-[84vh] w-[min(40rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="border-b border-line px-5 py-3">
        <h2 id={titleId} className="text-sm font-semibold">
          {mode === 'leave'
            ? t('handover.leaveTitle')
            : t('handover.removeTitle', { name: subject.name })}
        </h2>
      </div>
      <div className="px-5 py-4">
        {mode === 'remove' ? (
          <p className="text-sm text-content">{t('people.removeNote')}</p>
        ) : null}
        <p className={`text-sm text-muted ${mode === 'remove' ? 'mt-1' : ''}`}>
          {t(mode === 'leave' ? 'handover.leaveLead' : 'handover.removeLead')}
        </p>
        {holdings.isError ? (
          <InlineError>{t('handover.readFailed')}</InlineError>
        ) : handedOn ? (
          <p className="mt-3 text-sm text-content">{t('handover.handedOn')}</p>
        ) : holdings.data ? (
          <HoldingsBody
            holdings={holdings.data}
            teammates={teammates}
            choices={choices}
            setChoices={setChoices}
            note={note}
            setNote={setNote}
          />
        ) : (
          <p className="mt-3 text-sm text-muted">{t('handover.reading')}</p>
        )}
        {go.error ? (
          <div className="mt-3">
            <InlineError>{(go.error as Error).message}</InlineError>
          </div>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={leave}>
            {t('handover.cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={go.isPending || (!holdings.data && !holdings.isError)}
            onClick={() => go.mutate()}
          >
            {t(confirmKey)}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
