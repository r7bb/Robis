'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { dayWords } from '../reimbursements/reimbursement-model.ts';
import { hoursWords } from '../service-hours/service-hours-model.ts';
import { failureKey } from './failure.ts';
import { type CreditOutcome, creditIds, creditLines, creditOutcome } from './signup-model.ts';
import { type Sheet, useCredit } from './use-signup-sheets.ts';

/** Each button is at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

/**
 * Credit hours, once a sheet's day has come: everyone with a place, shift
 * by shift, ticked as showed up to begin with; an owner or admin unticks
 * whoever did not come and presses Credit hours. Those ticked get their
 * shift's hours as approved service hours; anyone credited before says
 * Credited and cannot be credited again. The waitlist is not listed.
 * Focus starts on the panel's heading, and how many were credited is read
 * out when it is done.
 */
export function CreditPanel({
  workspaceId,
  sheet,
  today,
  onClose,
}: {
  workspaceId: string;
  sheet: Sheet;
  today: string;
  onClose: () => void;
}) {
  const { t, plural, locale } = useT();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const lines = creditLines(sheet);
  const [showed, setShowed] = useState<ReadonlySet<string>>(
    () => new Set(lines.filter((line) => !line.credited).map((line) => line.signupId)),
  );
  const [done, setDone] = useState<CreditOutcome | null>(null);
  const credit = useCredit(workspaceId);
  useEffect(() => heading.current?.focus(), []);
  const chosen = creditIds(lines, showed);
  const toggle = (signupId: string, on: boolean) => {
    const next = new Set(showed);
    if (on) next.add(signupId);
    else next.delete(signupId);
    setShowed(next);
    setDone(null);
  };
  const submit = () => {
    if (credit.isPending || chosen.length === 0) return;
    credit.mutate(
      { sheetId: sheet.id, signupIds: chosen },
      { onSuccess: (answer) => setDone(creditOutcome(chosen.length, answer.credited)) },
    );
  };
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="space-y-3 rounded-lg border border-line/60 bg-surface/60 p-3 sm:p-4"
    >
      <h4
        ref={heading}
        id={`${id}-heading`}
        tabIndex={-1}
        className="text-sm font-semibold text-content outline-none"
      >
        {t('signups.creditHeading')}
      </h4>
      {lines.length === 0 ? (
        <p className="text-sm text-muted">{t('signups.creditNobody')}</p>
      ) : (
        <>
          <p className="max-w-[60ch] text-xs text-muted">
            {t('signups.creditHint', { day: dayWords(sheet.heldOn, today, locale) })}
          </p>
          <fieldset className="min-w-0">
            <legend className="sr-only">{t('signups.creditShowed')}</legend>
            <ul className="space-y-1">
              {lines.map((line) => {
                const detail = t('signups.creditLine', {
                  shift: line.shift,
                  hours: hoursWords(line.hours, locale),
                });
                return (
                  <li key={line.signupId} className="text-sm">
                    {line.credited ? (
                      <p className="flex min-h-6 flex-wrap items-center gap-x-2">
                        <span className="text-content">{line.name}</span>
                        <span className="text-xs text-muted">{detail}</span>
                        <span className="text-xs font-medium text-content">
                          {t('signups.credited')}
                        </span>
                      </p>
                    ) : (
                      <label className="flex min-h-6 flex-wrap items-center gap-x-2">
                        <input
                          type="checkbox"
                          checked={showed.has(line.signupId)}
                          onChange={(event) => toggle(line.signupId, event.target.checked)}
                          className="h-4 w-4 shrink-0 accent-accent"
                        />
                        <span className="text-content">{line.name}</span>
                        <span className="text-xs text-muted">{detail}</span>
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        </>
      )}
      <p role="status" className="text-sm text-content">
        {done === null
          ? null
          : done.credited > 0
            ? plural('signups.creditDone', done.credited)
            : t('signups.creditNone')}
        {done && done.passedOver > 0
          ? ` ${plural('signups.creditPassedOver', done.passedOver)}`
          : null}
      </p>
      {credit.isError ? <InlineError>{t(failureKey(credit.error))}</InlineError> : null}
      <div className="flex flex-wrap gap-2">
        {lines.length > 0 ? (
          <Button
            size="sm"
            variant="primary"
            className={ACTION}
            aria-busy={credit.isPending}
            aria-disabled={chosen.length === 0}
            aria-label={t('signups.creditSubmitFor', { title: sheet.title })}
            onClick={submit}
          >
            {t('signups.creditSubmit')}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" className={ACTION} onClick={onClose}>
          {t('signups.creditClose')}
        </Button>
      </div>
    </section>
  );
}
