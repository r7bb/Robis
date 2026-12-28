'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useId } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { coursesKeys, refusalText } from './courses-model.ts';

const CARD = 'rounded-xl border border-line/70 bg-raised p-4 shadow-card';

type Invitation = ResponseOf<(typeof contracts)['courses.list']>['invitations'][number];

/**
 * Courses asking you to teach them: you become an instructor, who reads
 * every team on the course, only by saying yes here.
 */
export function TeachInvitations({ invitations }: { invitations: readonly Invitation[] }) {
  const { t } = useT();
  const id = useId();
  const client = useQueryClient();
  const router = useRouter();
  const settle = () => client.invalidateQueries({ queryKey: coursesKeys.list, exact: true });
  const accept = useMutation({
    mutationFn: (invitationId: string) =>
      call(contracts['courses.invitation.accept'], { params: { invitationId } }),
    onSuccess: async ({ courseId }) => {
      await settle();
      router.push(`/courses/${courseId}`);
    },
  });
  const decline = useMutation({
    mutationFn: (invitationId: string) =>
      call(contracts['courses.invitation.decline'], { params: { invitationId } }),
    onSuccess: settle,
  });
  if (invitations.length === 0) return null;
  const busy = accept.isPending || decline.isPending;
  const failed = accept.error ?? decline.error;
  return (
    <section aria-labelledby={`${id}-asked`} className={CARD}>
      <h2 id={`${id}-asked`} className="text-sm font-semibold text-content">
        {t('courses.invitations')}
      </h2>
      <ul className="mt-2 space-y-2">
        {invitations.map((asked) => (
          <li key={asked.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 text-content">
              {asked.invitedBy
                ? t('courses.invitationLine', {
                    course: asked.course.name,
                    term: asked.course.term,
                    name: asked.invitedBy,
                  })
                : t('courses.invitationLineNoName', {
                    course: asked.course.name,
                    term: asked.course.term,
                  })}
            </span>
            <Button
              size="sm"
              variant="primary"
              className="min-h-9"
              disabled={busy}
              onClick={() => accept.mutate(asked.id)}
            >
              {t('courses.accept')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="min-h-9"
              disabled={busy}
              onClick={() => decline.mutate(asked.id)}
            >
              {t('courses.decline')}
            </Button>
          </li>
        ))}
      </ul>
      <div aria-live="polite">
        {failed ? (
          <div className="mt-2">
            <InlineError>{refusalText(failed, t('courses.failed'))}</InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}
