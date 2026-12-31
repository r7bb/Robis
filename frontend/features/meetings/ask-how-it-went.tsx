'use client';

import { ChartBarHorizontalIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { reviewedDay } from '../documents/review-model.ts';
import { SurveyForm } from '../surveys/survey-form.tsx';
import { type SurveyValues, surveyHref } from '../surveys/survey-model.ts';
import { meetingReviewValues } from './meeting-review-model.ts';
import type { Meeting } from './types.ts';

/** The workspace a meeting is in and its members today, to ask how it went. */
export type HowItWent = { workspaceId: string; members: readonly Member[] };

/**
 * Ask how it went, on a meeting that has started or ended, for owners and
 * admins: the new survey form, filled in as a review of this meeting for
 * those invited, to change before it opens. Opening it goes to the
 * survey's page.
 */
export function AskHowItWent({
  meeting,
  review,
}: {
  meeting: Meeting;
  /** Null where it is not offered: nothing is shown. */
  review: HowItWent | null;
}) {
  if (!review) return null;
  return <AskButton meeting={meeting} {...review} />;
}

function AskButton({
  workspaceId,
  meeting,
  members,
}: HowItWent & {
  meeting: Meeting;
}) {
  const { t } = useT();
  const router = useRouter();
  // Filled in on the click, so the closing day counts from the day it is asked.
  const [values, setValues] = useState<SurveyValues | null>(null);
  const begin = () =>
    setValues(
      meetingReviewValues(
        { meeting, members, day: reviewedDay(meeting.nextStartsAt), now: new Date() },
        t,
      ),
    );
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="min-h-6"
        data-ask-how-it-went
        aria-haspopup="dialog"
        aria-label={t('meeting.askHowItWentFor', { title: meeting.title })}
        onClick={begin}
      >
        <ChartBarHorizontalIcon aria-hidden="true" className="h-4 w-4" />
        {t('meeting.askHowItWent')}
      </Button>
      {values ? (
        <ToolDialog
          title={t('surveys.newTitle')}
          width="w-[min(40rem,calc(100%-2rem))]"
          onClose={() => setValues(null)}
        >
          <SurveyForm
            workspaceId={workspaceId}
            review={values}
            onCancel={() => setValues(null)}
            onDone={(id) => {
              setValues(null);
              router.push(surveyHref(workspaceId, id));
            }}
          />
        </ToolDialog>
      ) : null}
    </>
  );
}
