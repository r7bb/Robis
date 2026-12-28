'use client';

import { useParams } from 'next/navigation';
import { CourseShell } from '../../../features/courses/course-shell.tsx';
import { CourseView, useCourseDetail } from '../../../features/courses/course-view.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';

/** One course: its teams, its instructors, and forming teams. */
export default function CoursePage() {
  const { courseId } = useParams<{ courseId: string }>();
  const { t } = useT();
  const detail = useCourseDetail(courseId);
  const course = detail.data?.course;
  return (
    <CourseShell
      title={course?.name ?? t('courses.title')}
      lead={course ? [course.code, course.term].filter(Boolean).join(' · ') : ''}
      back={{ href: '/courses', label: t('courses.back') }}
    >
      <CourseView courseId={courseId} />
    </CourseShell>
  );
}
