'use client';

import {
  BUDGET_LINE_NAME_MAX,
  BUDGET_LINES_MAX,
  BUDGET_NAME_MAX,
  BUDGETS_MAX,
  type BudgetLineKind,
} from '@robis/shared';
import { type FormEvent, useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { useDues } from '../dues/use-dues.ts';
import { errorId, FIELD, Field } from '../reimbursements/field.tsx';
import {
  type BudgetDraft,
  type BudgetProblems,
  blankLine,
  checkBudget,
  copyBudgetDraft,
  draftOf,
  droppedLines,
  type LineDraft,
} from './budget-model.ts';
import { type Budget, useSaveBudget } from './use-budgets.ts';

function submitLabel(editing: boolean, pending: boolean): MessageKey {
  if (editing) return pending ? 'budgets.form.saving' : 'budgets.form.save';
  return pending ? 'budgets.form.adding' : 'budgets.form.add';
}

function failureKey(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return 'budgets.form.failed';
  if (error.code === 'too_many') return 'budgets.tooMany';
  if (error.code === 'line_in_use') return 'budgets.form.lineInUse';
  if (error.code === 'archived') return 'budgets.form.archived';
  if (error.code === 'dues_period_twice') return 'budgets.form.duesTwice';
  return 'budgets.form.failed';
}

/**
 * A budget's form, for an owner or admin: its name, its days, and its
 * lines, each spending or income with what is planned and, for income, the
 * dues period it collects if any. New, or changing `budget`. A line taken
 * out takes its requests off it, and the form says so before saving.
 */
export function BudgetForm({
  workspaceId,
  currency,
  budget,
  copyOf,
  onDone,
}: {
  workspaceId: string;
  currency: string;
  budget?: Budget;
  /** A budget to start next term's from: saved as a new budget. */
  copyOf?: Budget;
  onDone: (budgetId?: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  const [draft, setDraft] = useState<BudgetDraft>(() =>
    copyOf ? copyBudgetDraft(copyOf) : draftOf(budget),
  );
  const [shown, setShown] = useState<BudgetProblems>({ line: {} });
  const next = useRef(1);
  const saving = useSaveBudget(workspaceId, budget?.id);
  const dropped = budget ? droppedLines(budget.lines, draft.lines) : [];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (saving.isPending) return;
    const { problems, body } = checkBudget(draft);
    setShown(problems);
    if (body) saving.mutate(body, { onSuccess: (saved) => onDone(saved.budget.id) });
  };
  const set = (patch: Partial<BudgetDraft>) => setDraft({ ...draft, ...patch });
  const setLine = (key: string, patch: Partial<LineDraft>) =>
    set({ lines: draft.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) });
  const addLine = (kind: BudgetLineKind) => {
    next.current += 1;
    set({ lines: [...draft.lines, blankLine(`new-${next.current}`, kind)] });
  };
  const problem = (key: MessageKey | undefined) => (key ? t(key) : null);
  const invalid = (field: string, key: MessageKey | undefined) => ({
    'aria-invalid': Boolean(key),
    'aria-describedby': key ? errorId(`${id}-${field}`) : undefined,
  });

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={
        budget
          ? t('budgets.form.editLabel')
          : copyOf
            ? t('budgets.form.copyLabel', { name: copyOf.name })
            : t('budgets.form.newLabel')
      }
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <Field label={t('budgets.form.name')} id={`${id}-name`} error={problem(shown.name)}>
        <input
          id={`${id}-name`}
          maxLength={BUDGET_NAME_MAX}
          value={draft.name}
          placeholder={t('budgets.form.namePlaceholder')}
          onChange={(event) => set({ name: event.target.value })}
          className={FIELD}
          {...invalid('name', shown.name)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={t('budgets.form.startsOn')}
          id={`${id}-startsOn`}
          error={problem(shown.startsOn)}
        >
          <input
            id={`${id}-startsOn`}
            type="date"
            value={draft.startsOn}
            onChange={(event) => set({ startsOn: event.target.value })}
            className={FIELD}
            {...invalid('startsOn', shown.startsOn)}
          />
        </Field>
        <Field label={t('budgets.form.endsOn')} id={`${id}-endsOn`} error={problem(shown.endsOn)}>
          <input
            id={`${id}-endsOn`}
            type="date"
            value={draft.endsOn}
            onChange={(event) => set({ endsOn: event.target.value })}
            className={FIELD}
            {...invalid('endsOn', shown.endsOn)}
          />
        </Field>
      </div>
      <p className="text-xs text-faint">{t('budgets.form.currency', { currency })}</p>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-content">{t('budgets.form.lines')}</legend>
        {draft.lines.map((line, index) => (
          <LineFields
            key={line.key}
            workspaceId={workspaceId}
            formId={id}
            line={line}
            index={index}
            problems={shown.line[line.key] ?? {}}
            onChange={(patch) => setLine(line.key, patch)}
            onRemove={
              draft.lines.length > 1
                ? () => set({ lines: draft.lines.filter((one) => one.key !== line.key) })
                : null
            }
          />
        ))}
        {shown.lines ? <InlineError>{t(shown.lines, { n: BUDGET_LINES_MAX })}</InlineError> : null}
        {draft.lines.length < BUDGET_LINES_MAX ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="min-h-6"
              onClick={() => addLine('spending')}
            >
              {t('budgets.form.addSpending')}
            </Button>
            <Button size="sm" variant="ghost" className="min-h-6" onClick={() => addLine('income')}>
              {t('budgets.form.addIncome')}
            </Button>
          </div>
        ) : null}
      </fieldset>
      {dropped.length > 0 ? (
        <p role="status" className="text-sm text-muted">
          {t('budgets.form.droppedNote', { names: dropped.map((line) => line.name).join(', ') })}
        </p>
      ) : null}
      {saving.isError ? (
        <InlineError>{t(failureKey(saving.error), { n: BUDGETS_MAX })}</InlineError>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving.isPending}>
          {t(submitLabel(Boolean(budget), saving.isPending))}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          {t('budgets.form.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** One line's fields: name, kind, planned, and for income the dues period it collects. */
function LineFields({
  workspaceId,
  formId,
  line,
  index,
  problems,
  onChange,
  onRemove,
}: {
  workspaceId: string;
  formId: string;
  line: LineDraft;
  index: number;
  problems: { name?: MessageKey; planned?: MessageKey };
  onChange: (patch: Partial<LineDraft>) => void;
  onRemove: (() => void) | null;
}) {
  const { t } = useT();
  const at = `${formId}-line-${line.key}`;
  const named = line.name.trim() || t('budgets.form.lineN', { n: index + 1 });
  const invalid = (field: string, key: MessageKey | undefined) => ({
    'aria-invalid': Boolean(key),
    'aria-describedby': key ? errorId(`${at}-${field}`) : undefined,
  });
  return (
    <div className="grid gap-3 rounded-lg border border-line/60 bg-surface p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start">
      <Field
        label={t('budgets.form.lineName')}
        id={`${at}-name`}
        error={problems.name ? t(problems.name) : null}
      >
        <input
          id={`${at}-name`}
          maxLength={BUDGET_LINE_NAME_MAX}
          value={line.name}
          placeholder={t(
            line.kind === 'income'
              ? 'budgets.form.incomePlaceholder'
              : 'budgets.form.spendingPlaceholder',
          )}
          onChange={(event) => onChange({ name: event.target.value })}
          className={FIELD}
          {...invalid('name', problems.name)}
        />
      </Field>
      <Field label={t('budgets.form.kind')} id={`${at}-kind`}>
        <select
          id={`${at}-kind`}
          value={line.kind}
          onChange={(event) =>
            onChange({ kind: event.target.value as BudgetLineKind, duesPeriodId: '' })
          }
          className={FIELD}
        >
          <option value="spending">{t('budgets.kind.spending')}</option>
          <option value="income">{t('budgets.kind.income')}</option>
        </select>
      </Field>
      <Field
        label={t('budgets.form.planned')}
        id={`${at}-planned`}
        error={problems.planned ? t(problems.planned) : null}
      >
        <input
          id={`${at}-planned`}
          inputMode="decimal"
          autoComplete="off"
          value={line.planned}
          placeholder="250.00"
          onChange={(event) => onChange({ planned: event.target.value })}
          className={`${FIELD} tabular-nums`}
          {...invalid('planned', problems.planned)}
        />
      </Field>
      {onRemove ? (
        <Button
          size="sm"
          variant="ghost"
          className="min-h-6 sm:mt-5"
          aria-label={t('budgets.form.removeLineFor', { name: named })}
          onClick={onRemove}
        >
          {t('budgets.form.removeLine')}
        </Button>
      ) : (
        <span aria-hidden="true" />
      )}
      {line.kind === 'income' ? (
        <DuesPicker
          workspaceId={workspaceId}
          id={`${at}-dues`}
          value={line.duesPeriodId}
          onChange={(duesPeriodId) => onChange({ duesPeriodId })}
        />
      ) : null}
    </div>
  );
}

/** The dues period an income line collects: those in use, and the one already linked. */
function DuesPicker({
  workspaceId,
  id,
  value,
  onChange,
}: {
  workspaceId: string;
  id: string;
  value: string;
  onChange: (periodId: string) => void;
}) {
  const { t } = useT();
  const dues = useDues(workspaceId);
  const periods = (dues.data?.periods ?? []).filter(
    (period) => period.archivedAt === null || period.id === value,
  );
  return (
    <Field
      label={t('budgets.form.dues')}
      id={id}
      hint={t('budgets.form.duesHint')}
      className="sm:col-span-3"
    >
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={FIELD}
      >
        <option value="">{t('budgets.form.duesNone')}</option>
        {periods.map((period) => (
          <option key={period.id} value={period.id}>
            {period.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
