'use client';

import type { SurveyState as State } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reviewDay, reviewedDay } from '../documents/review-model.ts';

/** Each state's look: open outlined, closed the quieter. Its word always says it. */
const STATE_TONES: Readonly<Record<State, string>> = {
  open: 'text-content ring-content/35',
  closed: 'bg-content/5 text-muted ring-line',
};

export function SurveyState({ state }: { state: State }) {
  const { t } = useT();
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ring-1 ring-inset ${STATE_TONES[state]}`}
    >
      {t(`surveys.state.${state}`)}
    </span>
  );
}

/** The day a survey closed, as the reader's day; its closing day if that is all there is. */
export function closedDay(survey: { closedAt: string | null; closesOn: string }): string {
  return survey.closedAt ? reviewedDay(survey.closedAt) : reviewDay(survey.closesOn);
}
