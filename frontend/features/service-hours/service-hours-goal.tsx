'use client';

import { CopyIcon } from '@phosphor-icons/react';
import { SERVICE_GOAL_MAX, SERVICE_GOAL_MIN } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';
import { errorId, FIELD, Field } from '../reimbursements/field.tsx';
import {
  belowGoalMentions,
  type GoalFilter,
  goalCounts,
  goalStanding,
  type HoursLine,
  hoursNumber,
  parseGoal,
} from './service-hours-model.ts';
import { useSetGoal } from './use-service-hours.ts';

/** Each button is at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

/**
 * The workspace's service hours goal, for an owner or admin, folded under
 * a line that says what it is, as the attendance expectation is: a whole
 * number of hours with Save, and Clear once one is set. Keyed by the
 * caller on the saved value, so the field starts from it.
 */
export function GoalControl({ workspaceId, goal }: { workspaceId: string; goal: number | null }) {
  const { t, plural } = useT();
  const id = useId();
  const inputId = `${id}-hours`;
  const hintId = `${id}-hint`;
  const save = useSetGoal(workspaceId);
  const [typed, setTyped] = useState(goal === null ? '' : String(goal));
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = parseGoal(typed);
    setInvalid(value === null);
    if (value !== null) save.mutate(value);
  }

  const error = invalid
    ? t('serviceHours.goal.invalid')
    : save.isError
      ? t('serviceHours.goal.failed')
      : null;
  return (
    <details className="text-sm" data-service-hours-goal>
      <summary className="inline-flex min-h-6 cursor-pointer items-center rounded-md px-1.5 text-muted hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {goal === null
          ? t('serviceHours.goal.summaryNone')
          : plural('serviceHours.goal.summarySet', goal)}
      </summary>
      <form
        onSubmit={submit}
        noValidate
        className="mt-2 max-w-[60ch] rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
      >
        <Field label={t('serviceHours.goal.field')} id={inputId} error={error}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5">
              <input
                id={inputId}
                type="number"
                inputMode="numeric"
                min={SERVICE_GOAL_MIN}
                max={SERVICE_GOAL_MAX}
                step={1}
                value={typed}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId(inputId) : hintId}
                onChange={(event) => setTyped(event.target.value)}
                className={`${FIELD} w-24 tabular-nums`}
              />
              <span aria-hidden="true" className="text-muted">
                {t('serviceHours.goal.unit')}
              </span>
            </span>
            <Button size="sm" type="submit" className={ACTION} disabled={save.isPending}>
              {t(save.isPending ? 'serviceHours.goal.saving' : 'serviceHours.goal.save')}
            </Button>
            {goal !== null ? (
              <Button
                size="sm"
                type="button"
                variant="ghost"
                className={ACTION}
                disabled={save.isPending}
                onClick={() => {
                  setInvalid(false);
                  save.mutate(null);
                }}
              >
                {t('serviceHours.goal.clear')}
              </Button>
            ) : null}
          </div>
        </Field>
        {error ? null : (
          <p id={hintId} className="mt-1 text-xs text-faint">
            {t('serviceHours.goal.hint')}
          </p>
        )}
      </form>
    </details>
  );
}

const FILTERS: readonly { value: GoalFilter; label: 'all' | 'met' | 'below' }[] = [
  { value: 'all', label: 'all' },
  { value: 'met', label: 'met' },
  { value: 'below', label: 'below' },
];

/**
 * For the keeper, when a goal is set: how many on the roster met it, with
 * All, Met and Below the goal to choose whom the table shows, each with
 * its count, and the @names below it to copy when anyone is.
 */
export function GoalSummary({
  lines,
  goal,
  filter,
  onFilter,
}: {
  lines: readonly HoursLine[];
  goal: number;
  filter: GoalFilter;
  onFilter: (filter: GoalFilter) => void;
}) {
  const { t, plural } = useT();
  const counts = goalCounts(lines, goal);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-[60ch] text-pretty text-sm text-content" data-service-hours-goal-line>
        {plural('serviceHours.goal.keeper', goal, { met: counts.met, all: counts.all })}
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <fieldset className="flex min-w-0 flex-wrap gap-1.5">
          <legend className="sr-only">{t('serviceHours.goal.filter.label')}</legend>
          {FILTERS.map((choice) => (
            <Button
              key={choice.value}
              size="sm"
              className={ACTION}
              variant={choice.value === filter ? 'secondary' : 'ghost'}
              aria-pressed={choice.value === filter}
              onClick={() => onFilter(choice.value)}
            >
              {t(`serviceHours.goal.filter.${choice.label}`)}
              <span className="tabular-nums text-accent-soft">{counts[choice.value]}</span>
            </Button>
          ))}
        </fieldset>
        {counts.below > 0 ? <CopyBelow mentions={belowGoalMentions(lines, goal)} /> : null}
      </div>
    </div>
  );
}

/** Copy the @names below the goal, to paste into a reminder, as the attendance record does. */
function CopyBelow({ mentions }: { mentions: string }) {
  const { t } = useT();
  const { said, copy } = useCopy();
  return (
    <Button
      size="sm"
      variant="ghost"
      className={ACTION}
      data-service-hours-copy-below
      onClick={() => void copy(mentions)}
    >
      <CopyIcon size={14} aria-hidden="true" />
      <span aria-live="polite">
        {said === 'copied'
          ? t('copy.copied')
          : said === 'failed'
            ? t('copy.failed')
            : t('serviceHours.goal.copyBelow')}
      </span>
    </Button>
  );
}

/** "Below the goal" under a line's hours when it is below: words, not colour alone. */
export function BelowGoalMark({ hours, goal }: { hours: number; goal: number | null }) {
  const { t } = useT();
  if (goalStanding(hours, goal) !== 'below') return null;
  return (
    <span className="block text-xs text-content" data-service-hours-below>
      {t('serviceHours.goal.belowMark')}
    </span>
  );
}

/** A member's own approved hours against the goal, and whether they met it, in words. */
export function OwnGoal({ approvedHours, goal }: { approvedHours: number; goal: number }) {
  const { t, plural, locale } = useT();
  const standing = goalStanding(approvedHours, goal);
  return (
    <p className="text-sm text-muted" data-service-hours-goal-own>
      {plural('serviceHours.goal.member', goal, { hours: hoursNumber(approvedHours, locale) })}{' '}
      <span className="text-content">
        {t(standing === 'met' ? 'serviceHours.goal.memberMet' : 'serviceHours.goal.memberBelow')}
      </span>
    </p>
  );
}
