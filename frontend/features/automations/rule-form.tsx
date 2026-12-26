'use client';

import Link from 'next/link';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useInSandbox } from '../sandbox/use-in-sandbox.ts';
import { actionHint, conditionsOf, type Draft } from './rule-draft.ts';
import { TRIGGERS, triggerLabel } from './rule-model.ts';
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
  const { t, locale } = useT();
  return (
    <div className="block text-xs text-faint sm:col-span-2">
      <label htmlFor={`${id}-action-value`}>
        {draft.action === 'assign' ? t('ruleForm.to') : t('ruleForm.with')}
      </label>
      {draft.action === 'assign' ? (
        <select
          id={`${id}-action-value`}
          className={FIELD}
          value={draft.text}
          onChange={(e) => set({ text: e.target.value })}
        >
          <option value="">{t('rule.nobody')}</option>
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
          placeholder={actionHint(draft.action, locale)}
          value={draft.text}
          onChange={(e) => set({ text: e.target.value })}
        />
      )}
    </div>
  );
}

function WhenFields({ draft, set }: { draft: Draft; set: (fields: Partial<Draft>) => void }) {
  const { t, locale } = useT();
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="block text-xs text-faint">
        {t('ruleForm.when')}
        <select
          className={FIELD}
          value={draft.trigger}
          onChange={(e) => set({ trigger: e.target.value as Draft['trigger'] })}
        >
          {TRIGGERS.map((trigger) => (
            <option key={trigger} value={trigger}>
              {triggerLabel(trigger, locale)}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs text-faint">
        {t('ruleForm.andIts')}
        <select
          className={FIELD}
          value={draft.field}
          onChange={(e) => set({ field: e.target.value as Draft['field'] })}
        >
          <option value="">{t('ruleForm.noCondition')}</option>
          <option value="status">{t('ruleForm.statusIs')}</option>
          <option value="priority">{t('ruleForm.priorityIs')}</option>
          <option value="label">{t('ruleForm.labelIs')}</option>
          <option value="title">{t('ruleForm.titleIs')}</option>
        </select>
      </label>
      <label className="block text-xs text-faint">
        {t('ruleForm.value')}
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
  const { t } = useT();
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
        {t('ruleForm.name')}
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
          {t('ruleForm.then')}
          <select
            className={FIELD}
            value={draft.action}
            onChange={(e) => set({ action: e.target.value as Draft['action'], text: '' })}
          >
            <option value="set_priority">{t('ruleForm.setPriority')}</option>
            <option value="set_status">{t('ruleForm.setStatus')}</option>
            <option value="assign">{t('ruleForm.assign')}</option>
            <option value="comment">{t('rule.action.comment')}</option>
            <option value="notify">{t('rule.action.tellAssignee')}</option>
            <option value="webhook">{t('ruleForm.webhook')}</option>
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
          {t('ruleForm.sandbox')}{' '}
          <Link href="/login?mode=register" className="text-content underline underline-offset-2">
            {t('ruleForm.createAccount')}
          </Link>{' '}
          {t('ruleForm.toAddRules')}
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
