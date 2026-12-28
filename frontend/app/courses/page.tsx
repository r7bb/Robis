'use client';

import { CourseShell } from '../../features/courses/course-shell.tsx';
import { CoursesView } from '../../features/courses/courses-view.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';

/** The courses someone teaches, above their teams' workspaces. */
export default function CoursesPage() {
  const { t } = useT();
  return (
    <CourseShell
      title={t('courses.title')}
      lead={t('courses.lead')}
      back={{ href: '/workspaces#workspaces', label: t('home.section.workspaces') }}
    >
      <CoursesView />
    </CourseShell>
  );
}
