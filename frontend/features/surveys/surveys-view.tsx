'use client';

import { ChartBarHorizontalIcon, PlusIcon } from '@phosphor-icons/react';
import { can, type Role } from '@robis/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { reviewDay } from '../documents/review-model.ts';
import { SurveyForm } from './survey-form.tsx';
import { surveyHref } from './survey-model.ts';
import { closedDay, SurveyState } from './survey-parts.tsx';
import { type SurveySummary, useSurveys } from './use-surveys.ts';

/**
 * The surveys page: open surveys first, soonest closing first, then the
 * closed ones. Owners and admins see every survey with how many have
 * answered, and open new ones; a member sees those they are asked, and
 * whether they have answered. A guest takes no part in surveys.
 */
export function SurveysView({ workspaceId, role }: { workspaceId: string; role?: Role }) {
  const { t, plural } = useT();
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const takesPart = Boolean(role) && can(role!, 'survey:answer');
  const list = useSurveys(workspaceId, takesPart);
  const mayManage = Boolean(role) && can(role!, 'survey:manage');
  const surveys = list.data?.surveys ?? [];

  if (role && !takesPart) {
    return <p className="text-sm text-muted">{t('surveys.guest')}</p>;
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" className="text-xs tabular-nums text-muted">
          {list.isSuccess ? plural('surveys.count', surveys.length) : null}
        </p>
        {mayManage ? (
          <Button
            variant="primary"
            className="min-h-9"
            aria-haspopup="dialog"
            onClick={() => setAdding(true)}
          >
            <PlusIcon aria-hidden="true" size={14} weight="bold" />
            {t('surveys.new')}
          </Button>
        ) : null}
      </div>
      {list.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('surveys.listFailed')}
        </p>
      ) : null}
      {list.isPending ? (
        <div aria-hidden="true" className="h-40 rounded-xl border border-line/50 bg-raised/60" />
      ) : null}
      {list.isSuccess && surveys.length === 0 ? (
        <Empty mayManage={mayManage} onAdd={() => setAdding(true)} />
      ) : null}
      {surveys.length > 0 ? (
        <ul aria-label={t('surveys.listLabel')} className="space-y-2">
          {surveys.map((survey) => (
            <SurveyRow key={survey.id} workspaceId={workspaceId} survey={survey} />
          ))}
        </ul>
      ) : null}
      {adding ? (
        <ToolDialog
          title={t('surveys.newTitle')}
          width="w-[min(40rem,calc(100%-2rem))]"
          onClose={() => setAdding(false)}
        >
          <SurveyForm
            workspaceId={workspaceId}
            onCancel={() => setAdding(false)}
            onDone={(id) => {
              setAdding(false);
              router.push(surveyHref(workspaceId, id));
            }}
          />
        </ToolDialog>
      ) : null}
    </div>
  );
}

/** What a row says under its title: how far it has got, and for you, whether you answered. */
function standing(survey: SurveySummary, t: ReturnType<typeof useT>['t']): string[] {
  const parts = [
    survey.state === 'open'
      ? t('surveys.closesAfter', { day: reviewDay(survey.closesOn) })
      : t('surveys.closedOn', { day: closedDay(survey) }),
  ];
  if (survey.progress) parts.push(t('surveys.progress', survey.progress));
  if (survey.me.answeredOn) parts.push(t('surveys.youAnswered'));
  else if (survey.me.asked && survey.state === 'open') parts.push(t('surveys.waitingForYou'));
  return parts;
}

function SurveyRow({ workspaceId, survey }: { workspaceId: string; survey: SurveySummary }) {
  const { t } = useT();
  return (
    <li
      data-survey={survey.id}
      className="relative rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card transition-colors hover:border-line"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Link
          href={surveyHref(workspaceId, survey.id)}
          className="min-w-0 break-words text-sm font-medium text-content after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
        >
          {survey.title}
        </Link>
        <SurveyState state={survey.state} />
      </div>
      <p className="mt-1 text-xs tabular-nums text-muted">{standing(survey, t).join(' · ')}</p>
    </li>
  );
}

/** No surveys yet: what one is for, and the way to start. */
function Empty({ mayManage, onAdd }: { mayManage: boolean; onAdd: () => void }) {
  const { t } = useT();
  return (
    <div
      data-empty="surveys"
      className="flex flex-col items-center rounded-xl border border-dashed border-line px-5 py-10 text-center"
    >
      <ChartBarHorizontalIcon aria-hidden="true" className="size-8 text-faint" weight="duotone" />
      <p className="mt-3 font-medium text-content">{t('surveys.emptyTitle')}</p>
      <p className="mt-1 max-w-sm text-pretty text-sm text-muted">
        {t(mayManage ? 'surveys.emptyLead' : 'surveys.emptyMember')}
      </p>
      {mayManage ? (
        <Button variant="primary" className="mt-4" aria-haspopup="dialog" onClick={onAdd}>
          <PlusIcon aria-hidden="true" size={14} weight="bold" />
          {t('surveys.new')}
        </Button>
      ) : null}
    </div>
  );
}
