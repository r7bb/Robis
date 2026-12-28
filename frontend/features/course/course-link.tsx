'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { type CourseLink, coursesKeys, namesLine, refusalText } from '../courses/courses-model.ts';
import { HealthSignals } from '../courses/team-health.tsx';
import { CourseScheduleCard } from './course-schedule-card.tsx';

const CARD = 'rounded-xl border border-line/70 bg-raised p-4 shadow-card';

/** The team's course, as everyone in the team may read it. */
function useCourseLink(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: coursesKeys.link(workspaceId),
    enabled,
    queryFn: () => call(contracts['course.link.get'], { params: { workspaceId } }),
  });
}

/**
 * The team's course, for everyone in it: which course, who teaches it and
 * what they read, so nothing is hidden from the team. Its owners also
 * answer courses asking it to join, and can leave; its owners and admins
 * see the course's schedule and choose whether to add it. Nothing when there is
 * neither a course nor a request.
 */
export function CourseLinkCard({ workspaceId }: { workspaceId: string }) {
  const link = useCourseLink(workspaceId);
  const data = link.data;
  if (!data || (!data.course && data.requests.length === 0)) return null;
  return (
    <div className="space-y-3">
      {data.course ? <Linked workspaceId={workspaceId} data={data} /> : null}
      {data.course ? <CourseScheduleCard workspaceId={workspaceId} /> : null}
      {data.requests.map((request) => (
        <Request key={request.id} workspaceId={workspaceId} request={request} />
      ))}
    </div>
  );
}

function useSettle(workspaceId: string) {
  const client = useQueryClient();
  return (next: CourseLink) => client.setQueryData(coursesKeys.link(workspaceId), next);
}

function Linked({ workspaceId, data }: { workspaceId: string; data: CourseLink }) {
  const { t } = useT();
  const id = useId();
  const settle = useSettle(workspaceId);
  const [sure, setSure] = useState(false);
  const leave = useMutation({
    mutationFn: () => call(contracts['course.link.leave'], { params: { workspaceId } }),
    onSuccess: settle,
  });
  const course = data.course;
  if (!course) return null;
  return (
    <section aria-labelledby={`${id}-course`} className={CARD} data-course-link="">
      <h2 id={`${id}-course`} className="text-sm font-medium text-content">
        {t('courseLink.title')}
      </h2>
      <p className="mt-1 max-w-[65ch] text-sm text-muted">
        {t('courseLink.on', { course: course.name, term: course.term })}
      </p>
      {course.instructors.length > 0 ? (
        <p className="mt-2 text-sm text-content">
          {t('courseLink.instructors', { names: namesLine(course.instructors) })}
        </p>
      ) : null}
      <p className="mt-2 text-sm text-content">
        {course.owner
          ? t('courseLink.owner', { name: course.owner.name })
          : t('courseLink.noOwner')}
      </p>
      {course.health ? (
        <section aria-labelledby={`${id}-health`} className="mt-3 border-t border-line/60 pt-3">
          <h3 id={`${id}-health`} className="text-xs font-medium text-content">
            {t('teamHealth.title')}
          </h3>
          <p className="mt-0.5 mb-2 max-w-[65ch] text-xs text-muted">{t('teamHealth.lead')}</p>
          <HealthSignals health={course.health} />
        </section>
      ) : null}
      {data.mayAnswer ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {sure ? (
            <>
              <Button variant="danger" disabled={leave.isPending} onClick={() => leave.mutate()}>
                {t('courseLink.leaveSure')}
              </Button>
              <Button variant="ghost" onClick={() => setSure(false)}>
                {t('courseLink.cancel')}
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setSure(true)}>
              {t('courseLink.leave')}
            </Button>
          )}
        </div>
      ) : null}
      <div aria-live="polite">
        {leave.error ? (
          <div className="mt-2">
            <InlineError>{refusalText(leave.error, t('courseLink.failed'))}</InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Request({
  workspaceId,
  request,
}: {
  workspaceId: string;
  request: CourseLink['requests'][number];
}) {
  const { t } = useT();
  const settle = useSettle(workspaceId);
  const answer = useMutation({
    mutationFn: (accept: boolean) =>
      call(contracts['course.link.answer'], {
        params: { workspaceId, courseId: request.id },
        body: { accept },
      }),
    onSuccess: settle,
  });
  return (
    <section className={CARD} aria-label={request.name}>
      <p className="max-w-[65ch] text-sm text-content">
        {t('courseLink.requestLead', {
          course: request.code ? `${request.name} (${request.code})` : request.name,
          term: request.term,
          names: namesLine(request.instructors),
        })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" disabled={answer.isPending} onClick={() => answer.mutate(true)}>
          {t('courseLink.accept')}
        </Button>
        <Button variant="ghost" disabled={answer.isPending} onClick={() => answer.mutate(false)}>
          {t('courseLink.decline')}
        </Button>
      </div>
      <div aria-live="polite">
        {answer.error ? (
          <div className="mt-2">
            <InlineError>{refusalText(answer.error, t('courseLink.failed'))}</InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}
