'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  type ActionDraft,
  actionKindsFor,
  type BranchDraft,
  blankAction,
  branchesAllowed,
  canAddBranch,
  canAddBranchAction,
  canAddMore,
  type Editor,
  newBranch,
  replaced,
  without,
} from './rule-editor.ts';
import { ActionFields, ConditionFields } from './rule-fields.tsx';
import { GROUP, QUIET } from './rule-styles.ts';
import type { RuleOptions } from './use-rule-options.ts';

/**
 * The rule's further actions ("Also do"), and its branches: each an
 * "Otherwise, if" with one condition and its own actions, and a last
 * "Otherwise" with none. One level deep; the first that matches runs.
 */

type Props = {
  editor: Editor;
  options: RuleOptions;
  set: (fields: Partial<Editor>) => void;
};

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={QUIET} onClick={onClick}>
      {label}
    </button>
  );
}

export function MoreActions({ editor, options, set }: Props) {
  const { t } = useT();
  const kinds = actionKindsFor(editor.trigger, false);
  const change = (index: number, next: ActionDraft) =>
    set({ more: replaced(editor.more, index, next) });
  return (
    <div className="space-y-3">
      {editor.more.map((action, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fully controlled rows; place is identity
        <div key={index} className={GROUP}>
          <ActionFields
            trigger={editor.trigger}
            kinds={kinds}
            action={action}
            options={options}
            label={t('ruleForm.alsoDo')}
            onChange={(next) => change(index, next)}
            extra={
              <RemoveButton
                label={t('ruleForm.removeAction')}
                onClick={() => set({ more: without(editor.more, index) })}
              />
            }
          />
        </div>
      ))}
      {canAddMore(editor) ? (
        <button
          type="button"
          className={QUIET}
          onClick={() => set({ more: [...editor.more, blankAction(kinds[0]!)] })}
        >
          {t('ruleForm.addAction')}
        </button>
      ) : null}
    </div>
  );
}

function Branch({
  editor,
  branch,
  index,
  options,
  onChange,
  onRemove,
}: {
  editor: Editor;
  branch: BranchDraft;
  index: number;
  options: RuleOptions;
  onChange: (next: BranchDraft) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const kinds = actionKindsFor(editor.trigger, false);
  const otherwise = branch.condition.field === '';
  const heading = otherwise
    ? t('ruleForm.otherwise')
    : t('ruleForm.otherwiseIfN', { n: String(index + 1) });
  return (
    <fieldset className={GROUP}>
      <legend className="px-1 text-xs font-medium text-content">{heading}</legend>
      {otherwise ? null : (
        <ConditionFields
          trigger={editor.trigger}
          condition={branch.condition}
          options={options}
          label={t('ruleForm.ifIts')}
          allowNone={false}
          onChange={(condition) => onChange({ ...branch, condition })}
        />
      )}
      {branch.actions.map((action, at) => (
        <ActionFields
          // biome-ignore lint/suspicious/noArrayIndexKey: fully controlled rows; place is identity
          key={at}
          trigger={editor.trigger}
          kinds={kinds}
          action={action}
          options={options}
          label={at === 0 ? t('ruleForm.then') : t('ruleForm.alsoDo')}
          onChange={(next) => onChange({ ...branch, actions: replaced(branch.actions, at, next) })}
          extra={
            branch.actions.length > 1 ? (
              <RemoveButton
                label={t('ruleForm.removeAction')}
                onClick={() => onChange({ ...branch, actions: without(branch.actions, at) })}
              />
            ) : undefined
          }
        />
      ))}
      <div className="flex flex-wrap gap-2">
        {canAddBranchAction(branch) ? (
          <button
            type="button"
            className={QUIET}
            onClick={() =>
              onChange({ ...branch, actions: [...branch.actions, blankAction(kinds[0]!)] })
            }
          >
            {t('ruleForm.addAction')}
          </button>
        ) : null}
        <RemoveButton label={t('ruleForm.removeBranch')} onClick={onRemove} />
      </div>
    </fieldset>
  );
}

export function Branches({ editor, options, set }: Props) {
  const { t } = useT();
  if (editor.trigger === 'schedule') return null;
  const allowed = branchesAllowed(editor);
  const add = (otherwise: boolean) =>
    set({ branches: [...editor.branches, newBranch(editor.trigger, otherwise)] });
  return (
    <section className="space-y-3 border-t border-line pt-3" aria-labelledby="rule-branches">
      <div>
        <h3 id="rule-branches" className="text-xs font-semibold text-content">
          {t('ruleForm.branches')}
        </h3>
        <p className="mt-0.5 max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
          {allowed ? t('ruleForm.branchesNote') : t('ruleForm.branchesNeedCondition')}
        </p>
      </div>
      {allowed
        ? editor.branches.map((branch, index) => (
            <Branch
              // biome-ignore lint/suspicious/noArrayIndexKey: fully controlled rows; place is identity
              key={index}
              editor={editor}
              branch={branch}
              index={index}
              options={options}
              onChange={(next) => set({ branches: replaced(editor.branches, index, next) })}
              onRemove={() => set({ branches: without(editor.branches, index) })}
            />
          ))
        : null}
      {canAddBranch(editor) ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={QUIET} onClick={() => add(false)}>
            {t('ruleForm.addBranch')}
          </button>
          <button type="button" className={QUIET} onClick={() => add(true)}>
            {t('ruleForm.addOtherwise')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
