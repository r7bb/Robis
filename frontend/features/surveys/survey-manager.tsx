'use client';

import { surveyMayRemind } from '@robis/shared';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reviewedDay } from '../documents/review-model.ts';
import { type SurveyPage, useSurveyAction } from './use-surveys.ts';

function failure(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * For owners and admins: how many of those asked have answered, who has
 * not (to remind them, never what anyone said), a reminder once a day,
 * and Close now, which asks first.
 */
export function SurveyManager({
  workspaceId,
  survey,
}: {
  workspaceId: string;
  survey: SurveyPage;
}) {
  const { t } = useT();
  const act = useSurveyAction(workspaceId, survey.id);
  const open = survey.state === 'open';
  const waiting = survey.waiting ?? [];
  const error = failure(act.error, t('surveys.failed'));
  return (
    <section
      aria-labelledby="survey-manage-heading"
      data-survey-manager=""
      className="space-y-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <h2 id="survey-manage-heading" className="text-sm font-semibold text-content">
        {t(open ? 'surveys.manage.heading' : 'surveys.manage.headingClosed')}
      </h2>
      <Progress survey={survey} />
      {open ? <Waiting people={waiting} /> : null}
      {open ? (
        <div className="flex flex-wrap items-center gap-2">
          {waiting.length > 0 ? (
            <Button
              size="sm"
              className="min-h-9"
              disabled={act.isPending || !surveyMayRemind(survey.lastRemindedAt, new Date())}
              onClick={() => act.mutate({ kind: 'remind' })}
            >
              {t('surveys.manage.remind')}
            </Button>
          ) : null}
          <CloseNow busy={act.isPending} onClose={() => act.mutate({ kind: 'close' })} />
        </div>
      ) : null}
      {survey.lastRemindedAt ? (
        <p className="text-xs text-faint">
          {t('surveys.manage.remindedOn', { day: reviewedDay(String(survey.lastRemindedAt)) })}
        </p>
      ) : null}
      {open ? <p className="text-xs text-muted">{t('surveys.manage.privacy')}</p> : null}
      {error ? <InlineError>{error}</InlineError> : null}
    </section>
  );
}

/** "4 of 6 answered", printed, and a bar showing as much beside it. */
function Progress({ survey }: { survey: SurveyPage }) {
  const { t } = useT();
  const { answered, total } = survey.progress ?? { answered: 0, total: 0 };
  const share = total === 0 ? 0 : Math.round((answered / total) * 100);
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium tabular-nums text-content">
        {t('surveys.progress', { answered, total })}
      </p>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-content/10">
        <div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

function Waiting({ people }: { people: NonNullable<SurveyPage['waiting']> }) {
  const { t } = useT();
  const headingId = useId();
  return (
    <div>
      <h3 id={headingId} className="mb-1 text-xs font-medium text-muted">
        {t('surveys.manage.waiting')}
        <span className="sr-only">:</span>{' '}
        <span className="tabular-nums text-faint">{people.length}</span>
      </h3>
      {people.length === 0 ? (
        <p className="text-xs text-faint">{t('surveys.manage.everyone')}</p>
      ) : (
        <ul aria-labelledby={headingId} data-survey-waiting="" className="space-y-0.5">
          {people.map((person) => (
            <li key={person.userId} className="break-words text-sm text-content">
              {person.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Close now: asks first, as nobody can answer after. */
function CloseNow({ busy, onClose }: { busy: boolean; onClose: () => void }) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button
        size="sm"
        variant="ghost"
        className="min-h-9"
        disabled={busy}
        onClick={() => setAsking(true)}
      >
        {t('surveys.manage.close')}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-xs text-content">{t('surveys.manage.closeAsk')}</p>
      <Button size="sm" variant="primary" className="min-h-9" disabled={busy} onClick={onClose}>
        {t('surveys.manage.closeYes')}
      </Button>
      <Button size="sm" variant="ghost" className="min-h-9" onClick={() => setAsking(false)}>
        {t('surveys.manage.closeNo')}
      </Button>
    </div>
  );
}
