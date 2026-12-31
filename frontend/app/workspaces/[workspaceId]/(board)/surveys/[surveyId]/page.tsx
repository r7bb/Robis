'use client';

import { useParams } from 'next/navigation';
import { SurveyDetail } from '../../../../../../features/surveys/survey-detail.tsx';
import { useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';

/** One survey: its questions to answer, and its results to whoever may read them. */
export default function SurveyPage() {
  const { workspaceId } = useWorkspaceRole();
  const { surveyId } = useParams<{ surveyId: string }>();
  return <SurveyDetail workspaceId={workspaceId} surveyId={surveyId} />;
}
