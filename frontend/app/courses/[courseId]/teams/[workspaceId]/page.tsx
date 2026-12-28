'use client';

import { useParams } from 'next/navigation';
import { useMemo } from 'react';
import { instructorReads } from '../../../../../features/course/observer-reads.ts';
import { ObserverParts } from '../../../../../features/course/observer-view.tsx';
import { CourseShell } from '../../../../../features/courses/course-shell.tsx';
import { useCourseDetail } from '../../../../../features/courses/course-view.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** One team of a course, read by an instructor exactly as its observer reads it. */
export default function CourseTeamPage() {
  const { courseId, workspaceId } = useParams<{ courseId: string; workspaceId: string }>();
  const { t } = useT();
  const detail = useCourseDetail(courseId);
  const reads = useMemo(() => instructorReads(courseId, workspaceId), [courseId, workspaceId]);
  const team = detail.data?.teams.find((one) => one.workspaceId === workspaceId);
  return (
    <CourseShell
      title={team?.name ?? t('observer.title')}
      lead={t('courseTeam.lead')}
      back={{ href: `/courses/${courseId}`, label: detail.data?.course.name ?? t('courses.back') }}
    >
      <ObserverParts reads={reads} />
    </CourseShell>
  );
}
