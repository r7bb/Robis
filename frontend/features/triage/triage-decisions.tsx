'use client';

import {
  ISSUE_PRIORITIES,
  type IssuePriority,
  TRIAGE_REASON_MAX,
  type TriageItem,
} from '@robis/shared';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { SnoozeChoices } from '../../components/snooze-choices.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { usePeople } from '../../lib/use-people.ts';
import type { Decision } from './use-triage.ts';

export type Asking = 'accept' | 'decline' | 'duplicate' | 'snooze' | null;

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
const PRIMARY =
  'whitespace-nowrap rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-50';
const QUIET =
  'whitespace-nowrap rounded-md border border-line px-3 py-1.5 text-sm text-content transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
const CANCEL =
  'whitespace-nowrap rounded-md px-2 py-1.5 text-sm text-faint transition hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * The four decisions on one issue. One is asked at a time: its own small
 * form opens in place, takes focus, and Escape or Not now puts the row of
 * buttons back.
 */
export function TriageDecisions({
  workspaceId,
  item,
  asking,
  onAsk,
  onDecide,
  pending,
  duplicatePicker,
}: {
  workspaceId: string;
  item: TriageItem;
  asking: Asking;
  onAsk: (asking: Asking) => void;
  onDecide: (decision: Decision) => void;
  pending: boolean;
  /** The copy-of picker, which needs the inbox's own search. */
  duplicatePicker: React.ReactNode;
}) {
  const { t } = useT();
  if (asking === 'accept') {
    return (
      <AcceptForm
        workspaceId={workspaceId}
        item={item}
        pending={pending}
        onCancel={() => onAsk(null)}
        onAccept={(priority, assigneeId) => onDecide({ kind: 'accept', priority, assigneeId })}
      />
    );
  }
  if (asking === 'decline') {
    return (
      <DeclineForm
        pending={pending}
        onCancel={() => onAsk(null)}
        onDecline={(reason) => onDecide({ kind: 'decline', reason })}
      />
    );
  }
  if (asking === 'duplicate') return <>{duplicatePicker}</>;
  if (asking === 'snooze') {
    return <SnoozeForm pending={pending} onAsk={onAsk} onDecide={onDecide} />;
  }
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{t('triage.decide', { key: item.key })}</legend>
      <button
        type="button"
        aria-keyshortcuts="A"
        className={PRIMARY}
        onClick={() => onAsk('accept')}
      >
        {t('triage.accept')} <KeyHint letter="A" />
      </button>
      <button
        type="button"
        aria-keyshortcuts="D"
        className={QUIET}
        onClick={() => onAsk('duplicate')}
      >
        {t('triage.copyOf')} <KeyHint letter="D" />
      </button>
      <button
        type="button"
        aria-keyshortcuts="R"
        className={QUIET}
        onClick={() => onAsk('decline')}
      >
        {t('triage.decline')} <KeyHint letter="R" />
      </button>
      <button type="button" aria-keyshortcuts="S" className={QUIET} onClick={() => onAsk('snooze')}>
        {t('triage.snooze')} <KeyHint letter="S" />
      </button>
    </fieldset>
  );
}

/** When to bring it back; focus starts on the first choice, as a small dialog's would. */
function SnoozeForm({
  pending,
  onAsk,
  onDecide,
}: {
  pending: boolean;
  onAsk: (asking: Asking) => void;
  onDecide: (decision: Decision) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector<HTMLElement>('button')?.focus(), []);
  return (
    <div ref={box}>
      <SnoozeChoices
        framed={false}
        pending={pending}
        onCancel={() => onAsk(null)}
        onChoose={(until) => onDecide({ kind: 'snooze', until })}
      />
    </div>
  );
}

function KeyHint({ letter }: { letter: string }) {
  return (
    <span aria-hidden="true" className="ml-1 font-mono text-[11px] opacity-60">
      {letter}
    </span>
  );
}

/** Onto the board: its priority as it came, or another, and someone to take it if wanted. */
function AcceptForm({
  workspaceId,
  item,
  pending,
  onCancel,
  onAccept,
}: {
  workspaceId: string;
  item: TriageItem;
  pending: boolean;
  onCancel: () => void;
  onAccept: (priority: string, assigneeId: string | null) => void;
}) {
  const { t } = useT();
  const { list } = usePeople(workspaceId);
  const people = list.filter((member) => member.kind === 'human');
  const [priority, setPriority] = useState<string>(item.priority);
  const [assigneeId, setAssigneeId] = useState('');
  const first = useRef<HTMLSelectElement>(null);
  const ids = useId();
  useEffect(() => first.current?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!pending) onAccept(priority, assigneeId || null);
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={escapeTo(onCancel)}
      className="flex flex-wrap items-end gap-3"
    >
      <label htmlFor={`${ids}-priority`} className="grid gap-1 text-xs text-muted">
        {t('triage.priority')}
        <select
          id={`${ids}-priority`}
          ref={first}
          value={priority}
          onChange={(event) => setPriority(event.target.value)}
          className={FIELD}
        >
          {ISSUE_PRIORITIES.map((choice) => (
            <option key={choice} value={choice}>
              {t(PRIORITY_WORDS[choice])}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={`${ids}-assignee`} className="grid gap-1 text-xs text-muted">
        {t('triage.assignee')}
        <select
          id={`${ids}-assignee`}
          value={assigneeId}
          onChange={(event) => setAssigneeId(event.target.value)}
          className={FIELD}
        >
          <option value="">{t('triage.nobodyYet')}</option>
          {people.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </select>
      </label>
      <span className="flex gap-2">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending ? t('triage.accepting') : t('triage.acceptOnto')}
        </button>
        <button type="button" onClick={onCancel} className={CANCEL}>
          {t('triage.notNow')}
        </button>
      </span>
    </form>
  );
}

/**
 * Reasons teams give most, a tap away and editable once picked: each is
 * written to be read by whoever filed the issue.
 */
const DECLINE_REASONS: readonly MessageKey[] = [
  'triage.reason.planned',
  'triage.reason.wontBuild',
  'triage.reason.fixed',
  'triage.reason.detail',
  'triage.reason.intended',
];

/** Each priority's name, as the board's badges say it. */
const PRIORITY_WORDS: Record<IssuePriority, MessageKey> = {
  NONE: 'priority.NONE',
  LOW: 'priority.LOW',
  MEDIUM: 'priority.MEDIUM',
  HIGH: 'priority.HIGH',
  URGENT: 'priority.URGENT',
};

/** Closed, with a sentence or two that whoever filed it will read. */
function DeclineForm({
  pending,
  onCancel,
  onDecline,
}: {
  pending: boolean;
  onCancel: () => void;
  onDecline: (reason: string) => void;
}) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  useEffect(() => field.current?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim() && !pending) onDecline(reason.trim());
  }

  return (
    <form onSubmit={submit} onKeyDown={escapeTo(onCancel)} className="grid gap-2">
      <label htmlFor={id} className="text-xs text-muted">
        {t('triage.whyNot')}
      </label>
      <textarea
        id={id}
        ref={field}
        name="decline-reason"
        rows={2}
        maxLength={TRIAGE_REASON_MAX}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        className={`${FIELD} resize-y`}
      />
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="sr-only">{t('triage.commonReasons')}</legend>
        {DECLINE_REASONS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setReason(t(key));
              field.current?.focus();
            }}
            className="min-h-6 rounded-full border border-line px-2 py-0.5 text-xs text-muted transition hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {t(key)}
          </button>
        ))}
      </fieldset>
      <span className="flex items-center gap-2">
        <button type="submit" disabled={pending || !reason.trim()} className={PRIMARY}>
          {pending ? t('triage.declining') : t('triage.decline')}
        </button>
        <button type="button" onClick={onCancel} className={CANCEL}>
          {t('triage.notNow')}
        </button>
        <span className="ml-auto text-xs tabular-nums text-faint">
          {reason.length}/{TRIAGE_REASON_MAX}
        </span>
      </span>
    </form>
  );
}

/** Escape inside a form puts the buttons back, as closing a small dialog would. */
export function escapeTo(onCancel: () => void) {
  return (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onCancel();
  };
}

export const TRIAGE_STYLES = { FIELD, PRIMARY, QUIET, CANCEL };
