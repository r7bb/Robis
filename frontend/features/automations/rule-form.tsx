'use client';

import Link from 'next/link';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useInSandbox } from '../sandbox/use-in-sandbox.ts';
import { ACTION_HINTS, conditionsOf, type Draft } from './rule-draft.ts';
import { TRIGGER_LABELS } from './rule-model.ts';
import { TryRule } from './try-rule.tsx';

/**
 * The rule form, for a new rule and for changing one: a name, when, one
 * condition and one action, with a way to try it on the last two weeks
 * before saving. A sandbox can try a rule but not save one.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content focus:border-accent-soft focus:outline-none';
export const QUIET =
  'rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:bg-surface hover:text-content disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const SAVE =
  'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

export type Member = { userId: string; name: string };

type Props = {
  workspaceId: string;
  members: Member[];
  initial: Draft;
  /** Which form this is, for its heading and its fields' ids. */
  id: string;
  heading: string;
  saveLabel: string;
  saving: boolean;
  error: Error | null;
  onSave: (draft: Draft, done: () => void) => void;
  /** Beside the save button, for a form that can be put away. */
  extra?: ReactNode;
};

function ActionValue({
  id,
  draft,
  members,
  set,
}: {
  id: string;
  draft: Draft;
  members: Member[];
  set: (fields: Partial<Draft>) => void;
}) {
  return (
    <div className="block text-xs text-faint sm:col-span-2">
      <label htmlFor={`${id}-action-value`}>{draft.action === 'assign' ? 'To' : 'With'}</label>
      {draft.action === 'assign' ? (
        <select
          id={`${id}-action-value`}
          className={FIELD}
          value={draft.text}
          onChange={(e) => set({ text: e.target.value })}
        >
          <option value="">nobody</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={`${id}-action-value`}
          className={FIELD}
          placeholder={ACTION_HINTS[draft.action]}
          value={draft.text}
          onChange={(e) => set({ text: e.target.value })}
        />
      )}
    </div>
  );
}

function WhenFields({ draft, set }: { draft: Draft; set: (fields: Partial<Draft>) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="block text-xs text-faint">
        When
        <select
          className={FIELD}
          value={draft.trigger}
          onChange={(e) => set({ trigger: e.target.value as Draft['trigger'] })}
        >
          {Object.entries(TRIGGER_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs text-faint">
        And its
        <select
          className={FIELD}
          value={draft.field}
          onChange={(e) => set({ field: e.target.value as Draft['field'] })}
        >
          <option value="">(no condition)</option>
          <option value="status">status is</option>
          <option value="priority">priority is</option>
          <option value="label">label is</option>
          <option value="title">title is</option>
        </select>
      </label>
      <label className="block text-xs text-faint">
        Value
        <input
          className={FIELD}
          disabled={!draft.field}
          value={draft.value}
          onChange={(e) => set({ value: e.target.value })}
        />
      </label>
    </div>
  );
}

export function RuleForm(props: Props) {
  const { workspaceId, members, initial, id, heading, saveLabel, saving, error, onSave, extra } =
    props;
  const [draft, setDraft] = useState<Draft>(initial);
  const sandbox = useInSandbox();
  const set = (fields: Partial<Draft>) => setDraft((current) => ({ ...current, ...fields }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(draft, () => setDraft(initial));
  };
  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-xl border border-line bg-raised p-4"
      aria-labelledby={id}
    >
      <h2 id={id} className="text-sm font-semibold text-content">
        {heading}
      </h2>
      <label className="block text-xs text-faint">
        Name
        <input
          className={FIELD}
          required
          maxLength={80}
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <WhenFields draft={draft} set={set} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-faint">
          Then
          <select
            className={FIELD}
            value={draft.action}
            onChange={(e) => set({ action: e.target.value as Draft['action'], text: '' })}
          >
            <option value="set_priority">set the priority</option>
            <option value="set_status">set the status</option>
            <option value="assign">assign it</option>
            <option value="comment">comment on it</option>
            <option value="notify">tell its assignee</option>
            <option value="webhook">send a webhook</option>
          </select>
        </label>
        <ActionValue id={id} draft={draft} members={members} set={set} />
      </div>
      <TryRule
        key={`${draft.trigger}:${draft.field}:${draft.value}`}
        workspaceId={workspaceId}
        trigger={draft.trigger}
        conditions={conditionsOf(draft)}
        className={QUIET}
      />
      {error ? (
        <p role="alert" className="text-xs text-danger-soft">
          {error.message}
        </p>
      ) : null}
      {sandbox ? (
        <p className="max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
          A sandbox can try a rule but not save one, since a rule acts on its own.{' '}
          <Link href="/login?mode=register" className="text-content underline underline-offset-2">
            Create an account
          </Link>{' '}
          to add rules.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={saving} className={SAVE}>
            {saveLabel}
          </button>
          {extra}
        </div>
      )}
    </form>
  );
}
