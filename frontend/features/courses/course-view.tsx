'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../lib/time.ts';
import { Instructors } from './course-instructors.tsx';
import { CourseScheduleSection } from './course-schedule.tsx';
import {
  type CourseDetail,
  coursesKeys,
  refusalText,
  shortId,
  type TeamHealthSignals,
} from './courses-model.ts';
import { CARD, FIELD, LINK } from './courses-view.tsx';
import { FormTeams } from './form-teams.tsx';
import { HealthSignals } from './team-health.tsx';
import { useRefresh } from './use-course-refresh.ts';

/** The course's detail, read once for every section of the page. */
export function useCourseDetail(courseId: string) {
  return useQuery({
    queryKey: coursesKeys.detail(courseId),
    queryFn: () => call(contracts['courses.get'], { params: { courseId } }),
  });
}

/** A course's page: its teams, forming them, its schedule, asking a team to join, its instructors, and deleting it. */
export function CourseView({ courseId }: { courseId: string }) {
  const { t } = useT();
  const detail = useCourseDetail(courseId);
  if (detail.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('courses.loadFailed')}
      </p>
    );
  }
  if (!detail.data) return null;
  const data = detail.data;
  return (
    <div className="space-y-8">
      <Teams data={data} />
      <FormTeams data={data} />
      <CourseScheduleSection data={data} />
      <AskTeam data={data} />
      <Instructors data={data} />
      {data.course.role === 'owner' ? <DeleteCourse data={data} /> : null}
    </div>
  );
}

function Teams({ data }: { data: CourseDetail }) {
  const { t } = useT();
  const courseId = data.course.id;
  const refresh = useRefresh(courseId);
  const remove = useMutation({
    mutationFn: (workspaceId: string) =>
      call(contracts['courses.removeTeam'], { params: { courseId, workspaceId } }),
    onSuccess: refresh,
  });
  const health = useQuery({
    queryKey: coursesKeys.health(courseId),
    enabled: data.teams.length > 0,
    queryFn: () => call(contracts['courses.health'], { params: { courseId } }),
  });
  const healthOf = (workspaceId: string) =>
    health.data?.teams.find((row) => row.workspaceId === workspaceId)?.health;
  return (
    <section aria-labelledby="course-teams">
      <h2 id="course-teams" className="text-sm font-semibold text-content">
        {t('coursePage.teams')}
      </h2>
      <p className="mt-1 text-xs text-muted">{t('coursePage.teamsLead')}</p>
      {data.teams.length > 0 ? (
        <p className="mt-1 text-xs text-muted">{t('teamHealth.courseLead')}</p>
      ) : null}
      {data.mail.sent + data.mail.waiting + data.mail.held > 0 ? (
        <p className="mt-1 text-xs text-content">{t('coursePage.mail', data.mail)}</p>
      ) : null}
      {data.teams.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t('coursePage.noTeams')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line/60 rounded-xl border border-line/70 bg-raised shadow-card">
          {data.teams.map((team) => (
            <li
              key={team.workspaceId}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"
            >
              <span className="text-sm font-medium text-content">{team.name}</span>
              {team.empty ? (
                <span className="text-xs text-faint">{t('coursePage.empty')}</span>
              ) : null}
              {team.courseMode ? (
                <Link
                  href={`/courses/${courseId}/teams/${team.workspaceId}`}
                  className={`text-xs ${LINK}`}
                >
                  {t('coursePage.open')}
                </Link>
              ) : (
                <span className="text-xs text-muted">{t('coursePage.off')}</span>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto min-h-9"
                disabled={remove.isPending}
                onClick={() => remove.mutate(team.workspaceId)}
              >
                {t('coursePage.remove')}
              </Button>
              {team.made && team.empty && data.course.role === 'owner' ? (
                <DeleteTeam courseId={courseId} workspaceId={team.workspaceId} name={team.name} />
              ) : null}
              <TeamSignals health={healthOf(team.workspaceId)} />
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite">
        {remove.error ? (
          <div className="mt-2">
            <InlineError>{refusalText(remove.error, t('courses.failed'))}</InlineError>
          </div>
        ) : null}
        {health.isError ? (
          <div className="mt-2">
            <InlineError>{t('teamHealth.failed')}</InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Delete a team the course made that nobody joined, after a second press. */
function DeleteTeam({
  courseId,
  workspaceId,
  name,
}: {
  courseId: string;
  workspaceId: string;
  name: string;
}) {
  const { t } = useT();
  const refresh = useRefresh(courseId);
  const [sure, setSure] = useState(false);
  const gone = useMutation({
    mutationFn: () => call(contracts['courses.deleteTeam'], { params: { courseId, workspaceId } }),
    onSuccess: refresh,
  });
  if (!sure) {
    return (
      <Button size="sm" variant="ghost" className="min-h-9" onClick={() => setSure(true)}>
        {t('coursePage.deleteTeam')}
      </Button>
    );
  }
  return (
    <div className="flex basis-full flex-wrap items-center gap-2 text-xs">
      <span className="text-content">{t('coursePage.deleteTeamLead', { name })}</span>
      <Button
        size="sm"
        variant="danger"
        className="min-h-9"
        disabled={gone.isPending}
        onClick={() => gone.mutate()}
      >
        {t('coursePage.deleteTeam')}
      </Button>
      <Button size="sm" variant="ghost" className="min-h-9" onClick={() => setSure(false)}>
        {t('coursePage.cancel')}
      </Button>
      {gone.error ? (
        <InlineError>{refusalText(gone.error, t('courses.failed'))}</InlineError>
      ) : null}
    </div>
  );
}

/** A team's health under its name, the whole row wide; nothing for a team not in course mode. */
function TeamSignals({ health }: { health: TeamHealthSignals | undefined }) {
  if (!health) return null;
  return (
    <div className="basis-full">
      <HealthSignals health={health} />
    </div>
  );
}

function AskTeam({ data }: { data: CourseDetail }) {
  const { t } = useT();
  const id = useId();
  const courseId = data.course.id;
  const refresh = useRefresh(courseId);
  const [address, setAddress] = useState('');
  const ask = useMutation({
    mutationFn: () =>
      call(contracts['courses.askTeam'], { params: { courseId }, body: { workspace: address } }),
    onSuccess: async () => {
      setAddress('');
      await refresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: (workspaceId: string) =>
      call(contracts['courses.removeTeam'], { params: { courseId, workspaceId } }),
    onSuccess: refresh,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ask.isPending && address.trim()) ask.mutate();
  };
  return (
    <section aria-labelledby={`${id}-ask`} className={CARD}>
      <h2 id={`${id}-ask`} className="text-sm font-medium text-content">
        {t('coursePage.ask')}
      </h2>
      <p className="mt-1 max-w-[65ch] text-xs text-muted">{t('coursePage.askLead')}</p>
      <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="block flex-1 text-xs text-muted">
          {t('coursePage.askField')}
          <input
            className={`mt-1 ${FIELD}`}
            value={address}
            maxLength={500}
            onChange={(event) => setAddress(event.target.value)}
          />
        </label>
        <Button type="submit" disabled={ask.isPending || !address.trim()} className="min-h-10">
          {t('coursePage.askSend')}
        </Button>
      </form>
      <div aria-live="polite">
        {ask.isSuccess ? <p className="mt-2 text-xs text-muted">{t('coursePage.asked')}</p> : null}
        {ask.error || withdraw.error ? (
          <div className="mt-2">
            <InlineError>
              {refusalText(ask.error ?? withdraw.error, t('courses.failed'))}
            </InlineError>
          </div>
        ) : null}
      </div>
      {data.asked.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-xs font-medium text-faint">{t('coursePage.waiting')}</h3>
          <ul className="mt-2 space-y-1">
            {data.asked.map((asked) => (
              <li key={asked.workspaceId} className="flex items-center gap-3 text-sm text-content">
                <span className="tabular-nums">
                  {t('coursePage.waitingFor', {
                    id: shortId(asked.workspaceId),
                    when: formatDay(asked.requestedAt),
                  })}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="min-h-9"
                  disabled={withdraw.isPending}
                  onClick={() => withdraw.mutate(asked.workspaceId)}
                >
                  {t('coursePage.withdraw')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function DeleteCourse({ data }: { data: CourseDetail }) {
  const { t } = useT();
  const router = useRouter();
  const client = useQueryClient();
  const [sure, setSure] = useState(false);
  const remove = useMutation({
    mutationFn: () => call(contracts['courses.delete'], { params: { courseId: data.course.id } }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: coursesKeys.list, exact: true });
      router.push('/courses');
    },
  });
  return (
    <section className="border-t border-line pt-6">
      <p className="text-xs text-muted">{t('coursePage.deleteLead')}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {sure ? (
          <>
            <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
              {t('coursePage.deleteSure')}
            </Button>
            <Button variant="ghost" onClick={() => setSure(false)}>
              {t('coursePage.cancel')}
            </Button>
          </>
        ) : (
          <Button variant="danger" onClick={() => setSure(true)}>
            {t('coursePage.delete')}
          </Button>
        )}
      </div>
      <div aria-live="polite">
        {remove.error ? (
          <div className="mt-2">
            <InlineError>{refusalText(remove.error, t('courses.failed'))}</InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}
