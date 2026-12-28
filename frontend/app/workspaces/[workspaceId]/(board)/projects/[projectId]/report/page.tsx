'use client';

import { useParams } from 'next/navigation';
import { ProjectReportView } from '../../../../../../../features/report/project-report.tsx';

/** A board's report for a period: to print, save as a PDF or download as Markdown. */
export default function ReportPage() {
  const { workspaceId, projectId } = useParams<{ workspaceId: string; projectId: string }>();
  return <ProjectReportView workspaceId={workspaceId} projectId={projectId} />;
}
