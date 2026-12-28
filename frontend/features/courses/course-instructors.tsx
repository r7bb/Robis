'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import { formatDay } from '../../lib/time.ts';
import { type CourseDetail, refusalText } from './courses-model.ts';
import { FIELD } from './courses-view.tsx';
import { useRefresh } from './use-course-refresh.ts';

/**
 * Who teaches a course: the owner asks someone by address, and they
 * become an instructor only when they say yes on their own courses page.
 * Anyone may leave; the owner removes others and withdraws an asking.
 */
export function Instructors({ data }: { data: CourseDetail }) {
  const { t } = useT();
  const id = useId();
  const router = useRouter();
  const courseId = data.course.id;
  const refresh = useRefresh(courseId);
  const me = useQuery(meQuery());
  const myId = me.data?.user.id;
  const owner = data.course.role === 'owner';
  const [email, setEmail] = useState('');
  const add = useMutation({
    mutationFn: () =>
      call(contracts['courses.addInstructor'], { params: { courseId }, body: { email } }),
    onSuccess: async () => {
      setEmail('');
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (userId: string) =>
      call(contracts['courses.removeInstructor'], { params: { courseId, userId } }),
    onSuccess: async (_none, userId) => {
      if (userId === myId) {
        router.push('/courses');
        return;
      }
      await refresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: (invitationId: string) =>
      call(contracts['courses.withdrawInstructor'], { params: { courseId, invitationId } }),
    onSuccess: refresh,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!add.isPending && email.trim()) add.mutate();
  };
  const failed = add.error ?? remove.error ?? withdraw.error;
  return (
    <section aria-labelledby={`${id}-people`}>
      <h2 id={`${id}-people`} className="text-sm font-semibold text-content">
        {t('coursePage.instructors')}
      </h2>
      <p className="mt-1 text-xs text-muted">{t('coursePage.instructorsLead')}</p>
      <ul className="mt-3 space-y-1">
        {data.instructors.map((person) => (
          <li key={person.userId} className="flex min-h-9 items-center gap-3 text-sm">
            <span className="text-content">{person.name}</span>
            <span className="text-xs text-faint">{t(`courses.role.${person.role}`)}</span>
            {person.userId === myId || (owner && person.role !== 'owner') ? (
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto min-h-9"
                disabled={remove.isPending}
                onClick={() => remove.mutate(person.userId)}
              >
                {person.userId === myId
                  ? t('coursePage.leave')
                  : t('coursePage.removeInstructor', { name: person.name })}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {data.invited.length > 0 ? (
        <div className="mt-3">
          <h3 className="text-xs font-medium text-muted">{t('coursePage.invited')}</h3>
          <ul className="mt-1 space-y-1">
            {data.invited.map((asked) => (
              <li key={asked.id} className="flex min-h-9 items-center gap-3 text-sm">
                <span className="min-w-0 truncate text-content">
                  {t('coursePage.invitedLine', {
                    email: asked.email,
                    when: formatDay(asked.invitedAt),
                  })}
                </span>
                {owner ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto min-h-9"
                    disabled={withdraw.isPending}
                    onClick={() => withdraw.mutate(asked.id)}
                  >
                    {t('coursePage.withdraw')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {owner ? (
        <form onSubmit={submit} className="mt-3 space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="block flex-1 text-xs text-muted">
              {t('coursePage.addField')}
              <input
                type="email"
                autoComplete="off"
                className={`mt-1 ${FIELD}`}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <Button type="submit" disabled={add.isPending || !email.trim()} className="min-h-10">
              {t('coursePage.add')}
            </Button>
          </div>
          <p className="text-xs text-muted">{t('coursePage.addLead')}</p>
        </form>
      ) : null}
      <div aria-live="polite">
        {add.isSuccess ? (
          <p className="mt-2 text-xs text-content">{t('coursePage.addSent')}</p>
        ) : null}
        {failed ? (
          <div className="mt-2">
            <InlineError>{refusalText(failed, t('courses.failed'))}</InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}
