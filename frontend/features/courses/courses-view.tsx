'use client';

import { COURSE_CODE_MAX, COURSE_NAME_MAX, COURSE_TERM_MAX, contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { coursesKeys, refusalText } from './courses-model.ts';
import { TeachInvitations } from './teach-invitations.tsx';

export const CARD = 'rounded-xl border border-line/70 bg-raised p-4 shadow-card';
export const FIELD =
  'min-h-10 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';
export const LINK =
  'rounded text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** The courses someone teaches, and a way to make one. */
export function CoursesView() {
  const { t, plural } = useT();
  const list = useQuery({
    queryKey: coursesKeys.list,
    queryFn: () => call(contracts['courses.list']),
  });
  if (list.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('courses.loadFailed')}
      </p>
    );
  }
  if (!list.data) return null;
  return (
    <div className="space-y-6">
      <TeachInvitations invitations={list.data.invitations} />
      {list.data.courses.length === 0 ? (
        <p className="text-sm text-muted">{t('courses.none')}</p>
      ) : (
        <ul className="divide-y divide-line/60 rounded-xl border border-line/70 bg-raised shadow-card">
          {list.data.courses.map((course) => (
            <li key={course.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
              <Link href={`/courses/${course.id}`} className={`text-sm font-medium ${LINK}`}>
                {course.name}
              </Link>
              <span className="text-xs text-muted">
                {[course.code, course.term].filter(Boolean).join(' · ')}
              </span>
              <span className="ml-auto text-xs tabular-nums text-faint">
                {plural('courses.teams', course.teams)} · {t(`courses.role.${course.role}`)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {list.data.mayCreate ? (
        <NewCourse />
      ) : (
        <p className="text-sm text-muted">{t('courses.mayNot')}</p>
      )}
    </div>
  );
}

function NewCourse() {
  const { t } = useT();
  const id = useId();
  const router = useRouter();
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [term, setTerm] = useState('');
  const [code, setCode] = useState('');
  const create = useMutation({
    mutationFn: () =>
      call(contracts['courses.create'], {
        body: { name, term, code: code.trim() === '' ? null : code },
      }),
    onSuccess: async (made) => {
      client.setQueryData(coursesKeys.detail(made.course.id), made);
      await client.invalidateQueries({ queryKey: coursesKeys.list });
      router.push(`/courses/${made.course.id}`);
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!create.isPending) create.mutate();
  };
  const fields = [
    { key: 'name', label: t('courses.name'), value: name, set: setName, max: COURSE_NAME_MAX },
    { key: 'term', label: t('courses.term'), value: term, set: setTerm, max: COURSE_TERM_MAX },
    { key: 'code', label: t('courses.code'), value: code, set: setCode, max: COURSE_CODE_MAX },
  ];
  return (
    <form onSubmit={submit} className={CARD} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-sm font-medium text-content">
        {t('courses.new')}
      </h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {fields.map((field) => (
          <label key={field.key} className="block text-xs text-muted">
            {field.label}
            <input
              className={`mt-1 ${FIELD}`}
              value={field.value}
              maxLength={field.max}
              required={field.key !== 'code'}
              onChange={(event) => field.set(event.target.value)}
            />
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={create.isPending}>
          {create.isPending ? t('courses.creating') : t('courses.create')}
        </Button>
      </div>
      <div aria-live="polite">
        {create.error ? (
          <div className="mt-3">
            <InlineError>{refusalText(create.error, t('courses.failed'))}</InlineError>
          </div>
        ) : null}
      </div>
    </form>
  );
}
