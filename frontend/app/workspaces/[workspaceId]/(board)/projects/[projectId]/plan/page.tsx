'use client';

import { can } from '@robis/shared';
import { useParams, useSearchParams } from 'next/navigation';
import { PlanWizard } from '../../../../../../../features/plans/plan-wizard.tsx';
import {
  PageFrame,
  useWorkspaceRole,
} from '../../../../../../../features/workspace/page-frame.tsx';

/** The longest description carried in from a link (Sapha's "plan a … app"). */
const CARRIED_MAX = 2000;

/** Plan a project on this board: a drafted plan, reviewed, then filed as issues. */
export default function PlanPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { projectId } = useParams<{ projectId: string }>();
  const about = useSearchParams().get('about')?.slice(0, CARRIED_MAX) ?? '';
  return (
    <PageFrame
      title="Plan a project"
      lead="Describe the app and who is building it. You get the tasks, who does each, what waits for what and a finish day, to change before any of it goes on the board."
    >
      {role && !can(role, 'issue:create') ? (
        <p className="text-sm text-muted">Only members who can add issues can plan a project.</p>
      ) : (
        <PlanWizard workspaceId={workspaceId} projectId={projectId} initialDescription={about} />
      )}
    </PageFrame>
  );
}
