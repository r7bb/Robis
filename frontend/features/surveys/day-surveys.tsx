'use client';

import { ChartBarHorizontalIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reviewDay } from '../documents/review-model.ts';
import { surveyHref } from './survey-model.ts';
import { useMySurveys } from './use-surveys.ts';

/**
 * Surveys on Your day: each one you are asked and have not answered while
 * it is open, in every workspace, the soonest closing first, in the style
 * of the documents to confirm above it. Each row opens the survey, where
 * sending your answers takes it off here. Nothing at all when there are none.
 */
export function DaySurveys({ now }: { now: Date | null }) {
  const { t } = useT();
  const mine = useMySurveys(now !== null);
  const list = mine.data?.surveys ?? [];
  if (!now || list.length === 0) return null;
  return (
    <section aria-label={t('surveys.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {list.map((survey) => (
          <li
            key={survey.surveyId}
            data-day-survey={survey.surveyId}
            className="relative flex items-start gap-2.5 rounded-lg bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07]"
          >
            <ChartBarHorizontalIcon
              aria-hidden="true"
              size={16}
              className="mt-0.5 shrink-0 text-muted"
            />
            <span className="min-w-0 flex-1">
              <Link
                href={surveyHref(survey.workspaceId, survey.surveyId)}
                className="block truncate rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
              >
                {t('surveys.day.title', { title: survey.title })}
              </Link>
              <span className="mt-0.5 block truncate text-xs text-muted">
                {t('surveys.day.due', {
                  day: reviewDay(survey.closesOn),
                  workspace: survey.workspaceName,
                })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
