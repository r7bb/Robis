'use client';

import { CopyIcon } from '@phosphor-icons/react';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';
import { errorId, FIELD, Field } from '../reimbursements/field.tsx';
import {
  type AttendanceLine,
  belowMentions,
  type ExpectationFilter,
  expectationCounts,
  parseExpectation,
  sharePercent,
  standingOf,
} from './attendance-model.ts';
import { useSetExpectation } from './use-attendance.ts';

/** Each button is at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

/**
 * The workspace's attendance expectation, for an owner or admin, folded
 * under a line that says what it is, as the quorum rule is on a meeting:
 * a whole percentage with Save, and Clear once one is set. Keyed by the
 * caller on the saved value, so the field starts from it.
 */
export function ExpectationControl({
  workspaceId,
  expectation,
}: {
  workspaceId: string;
  expectation: number | null;
}) {
  const { t } = useT();
  const id = useId();
  const inputId = `${id}-percent`;
  const hintId = `${id}-hint`;
  const save = useSetExpectation(workspaceId);
  const [typed, setTyped] = useState(expectation === null ? '' : String(expectation));
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = parseExpectation(typed);
    setInvalid(value === null);
    if (value !== null) save.mutate(value);
  }

  const error = invalid
    ? t('attendance.expectation.invalid')
    : save.isError
      ? t('attendance.expectation.failed')
      : null;
  return (
    <details className="text-sm" data-attendance-expectation>
      <summary className="inline-flex min-h-6 cursor-pointer items-center rounded-md px-1.5 text-muted hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {expectation === null
          ? t('attendance.expectation.summaryNone')
          : t('attendance.expectation.summarySet', { percent: expectation })}
      </summary>
      <form
        onSubmit={submit}
        noValidate
        className="mt-2 max-w-[60ch] rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
      >
        <Field label={t('attendance.expectation.field')} id={inputId} error={error}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5">
              <input
                id={inputId}
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                step={1}
                value={typed}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId(inputId) : hintId}
                onChange={(event) => setTyped(event.target.value)}
                className={`${FIELD} w-20 tabular-nums`}
              />
              <span aria-hidden="true" className="text-muted">
                %
              </span>
            </span>
            <Button size="sm" type="submit" className={ACTION} disabled={save.isPending}>
              {t(save.isPending ? 'attendance.expectation.saving' : 'attendance.expectation.save')}
            </Button>
            {expectation !== null ? (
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
                {t('attendance.expectation.clear')}
              </Button>
            ) : null}
          </div>
        </Field>
        {error ? null : (
          <p id={hintId} className="mt-1 text-xs text-faint">
            {t('attendance.expectation.hint')}
          </p>
        )}
      </form>
    </details>
  );
}

/**
 * For the keeper, when an expectation is set: what it is and how many on
 * the roster are below it, with Everyone and Below it to choose whom the
 * table shows, each with its count.
 */
export function ExpectationSummary({
  lines,
  meetings,
  expectation,
  filter,
  onFilter,
}: {
  lines: readonly AttendanceLine[];
  meetings: number;
  expectation: number;
  filter: ExpectationFilter;
  onFilter: (filter: ExpectationFilter) => void;
}) {
  const { t, plural } = useT();
  const counts = expectationCounts(lines, meetings, expectation);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-[60ch] text-pretty text-sm text-content" data-attendance-expectation-line>
        {counts.below === 0
          ? t('attendance.expectation.keeperNone', { percent: expectation })
          : plural('attendance.expectation.keeper', counts.below, { percent: expectation })}
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <fieldset className="flex min-w-0 flex-wrap gap-1.5">
          <legend className="sr-only">{t('attendance.filter.label')}</legend>
          {(['all', 'below'] as const).map((choice) => (
            <Button
              key={choice}
              size="sm"
              className={ACTION}
              variant={choice === filter ? 'secondary' : 'ghost'}
              aria-pressed={choice === filter}
              onClick={() => onFilter(choice)}
            >
              {t(choice === 'all' ? 'attendance.filter.all' : 'attendance.filter.below')}
              <span className="tabular-nums text-accent-soft">{counts[choice]}</span>
            </Button>
          ))}
        </fieldset>
        {counts.below > 0 ? (
          <CopyBelow mentions={belowMentions(lines, meetings, expectation)} />
        ) : null}
      </div>
    </div>
  );
}

/** Copy the @names below the expectation, to paste into a reminder, as the dues roster does. */
function CopyBelow({ mentions }: { mentions: string }) {
  const { t } = useT();
  const { said, copy } = useCopy();
  return (
    <Button
      size="sm"
      variant="ghost"
      className={ACTION}
      data-attendance-copy-below
      onClick={() => void copy(mentions)}
    >
      <CopyIcon size={14} aria-hidden="true" />
      <span aria-live="polite">
        {said === 'copied'
          ? t('copy.copied')
          : said === 'failed'
            ? t('copy.failed')
            : t('attendance.copyBelow')}
      </span>
    </Button>
  );
}

/** A member's own count against the expectation, and whether it meets it, in words. */
export function OwnExpectation({
  present,
  meetings,
  expectation,
}: {
  present: number;
  meetings: number;
  expectation: number;
}) {
  const { t } = useT();
  const standing = standingOf(present, meetings, expectation);
  return (
    <p className="mt-2 text-sm text-muted" data-attendance-expectation-own>
      {t('attendance.expectation.member', {
        percent: expectation,
        present,
        meetings,
        share: sharePercent(present, meetings),
      })}{' '}
      <span className="text-content">
        {t(
          standing === 'below'
            ? 'attendance.expectation.memberBelow'
            : 'attendance.expectation.memberMeets',
        )}
      </span>
    </p>
  );
}
