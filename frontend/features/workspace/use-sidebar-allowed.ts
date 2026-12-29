'use client';

import { can, type Role, seatsAvailable } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import type { Allowed } from '../../lib/sidebar-nav.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { useCourse } from '../course/use-course.ts';

/**
 * Which of the rail's links with `only` a person sees here: the main
 * pages and the folding groups ask the same, from the same cached reads.
 */
export function useSidebarAllowed(workspaceId: string, role: Role | undefined): Allowed {
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const course = useCourse(
    workspaceId,
    role === 'GUEST' && workspace.data?.workspace.courseMode === true,
  );
  // Contribution records are the team's: a guest has none to open. Check
  // ins are too, and show only where an admin turned them on.
  return {
    contribution: role !== undefined && can(role, 'contribution:read_own'),
    direct: workspace.data?.workspace.directMessagesEnabled ?? false,
    checkins:
      role !== undefined &&
      can(role, 'checkin:answer') &&
      workspace.data?.workspace.checkinEveryWeeks != null,
    // The course's observer, a guest, has a page of their own (D5).
    observer: course.data?.me.observer === true,
    // Seats, where organization mode offers them (O8): everyone here reads them.
    seats: seatsAvailable({
      organizationMode: workspace.data?.workspace.organizationMode ?? false,
    }),
  };
}
