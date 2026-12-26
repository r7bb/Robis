'use client';

import { conditionFieldsFor, type RuleTrigger } from '@robis/shared';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useInSandbox } from '../sandbox/use-in-sandbox.ts';
import { Branches, MoreActions } from './rule-branches.tsx';
import { actionKindsFor, type Editor, ruleBodyOf, withTrigger } from './rule-editor.ts';
import { ActionFields, ConditionFields, ScheduleFields } from './rule-fields.tsx';
import { TRIGGERS, triggerLabel } from './rule-model.ts';
import { FIELD, LABEL, SAVE } from './rule-styles.ts';
import { TryRule } from './try-rule.tsx';
import { type RuleOptions, useRuleOptions } from './use-rule-options.ts';

/**
 * The rule form, for a new rule and for changing one: a name, when (a
 * change, a schedule or an incoming webhook), a condition, what to do and
 * anything more, and branches for when the condition does not hold, with a
 * way to try it before saving. A sandbox can try a rule but not save one.
 */

export type Member = RuleOptions['members'][number];

type Props = {
  workspaceId: string;
  members: Member[];
  initial: Editor;
  /** Which form this is, for its heading and its fields' ids. */
  id: string;
  heading: string;
  saveLabel: string;
  saving: boolean;
  error: Error | null;
  onSave: (editor: Editor, done: () => void) => void;
  /** Beside the save button, for a form that can be put away. */
  extra?: ReactNode;
};

function WhenFields({
  id,
  editor,
  options,
  set,
}: {
  id: string;
  editor: Editor;
  options: RuleOptions;
  set: (fields: Partial<Editor>) => void;
}) {
  const { t, locale } = useT();
  const conditions = conditionFieldsFor(editor.trigger).length > 0;
  return (
    <div className="space-y-3">
      <label className={`${LABEL} max-w-sm`}>
        {t('ruleForm.when')}
        <select
          className={FIELD}
          value={editor.trigger}
          onChange={(e) => set(withTrigger(editor, e.target.value as RuleTrigger))}
        >
          {TRIGGERS.map((trigger) => (
            <option key={trigger} value={trigger}>
              {triggerLabel(trigger, locale)}
            </option>
          ))}
        </select>
      </label>
      {editor.trigger === 'schedule' ? (
        <ScheduleFields
          id={id}
          schedule={editor.schedule}
          onChange={(schedule) => set({ schedule })}
        />
      ) : null}
      {editor.trigger === 'webhook.received' ? (
        <p className="max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
          {t('ruleForm.webhookNote')}
        </p>
      ) : null}
      {conditions ? (
        <ConditionFields
          trigger={editor.trigger}
          condition={editor.condition}
          options={options}
          label={t('ruleForm.andIts')}
          onChange={(condition) => set({ condition })}
        />
      ) : null}
    </div>
  );
}

export function RuleForm(props: Props) {
  const { workspaceId, members, initial, id, heading, saveLabel, saving, error, onSave, extra } =
    props;
  const [editor, setEditor] = useState<Editor>(initial);
  const options = useRuleOptions(workspaceId, members);
  const sandbox = useInSandbox();
  const { t } = useT();
  const set = (fields: Partial<Editor>) => setEditor((current) => ({ ...current, ...fields }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(editor, () => setEditor(initial));
  };
  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-line bg-raised p-4"
      aria-labelledby={id}
    >
      <h2 id={id} className="text-sm font-semibold text-content">
        {heading}
      </h2>
      <label className={`${LABEL} max-w-sm`}>
        {t('ruleForm.name')}
        <input
          className={FIELD}
          required
          maxLength={80}
          value={editor.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <WhenFields id={id} editor={editor} options={options} set={set} />
      <ActionFields
        trigger={editor.trigger}
        kinds={actionKindsFor(editor.trigger, true)}
        action={editor.action}
        options={options}
        label={t('ruleForm.then')}
        onChange={(action) => set({ action })}
      />
      <MoreActions editor={editor} options={options} set={set} />
      <Branches editor={editor} options={options} set={set} />
      <TryRule workspaceId={workspaceId} body={ruleBodyOf(editor)} nameOf={nameOfMember(members)} />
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

const nameOfMember = (members: Member[]) => (id: string) =>
  members.find((m) => m.userId === id)?.name ?? id;
