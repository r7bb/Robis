'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';
import { formatDay } from '../../lib/time.ts';
import { reviewDay } from '../documents/review-model.ts';
import { CommitteeForm } from './committee-form.tsx';
import { type Committee, useRemoveCommittee } from './use-committees.ts';

const LINK =
  'rounded text-content underline decoration-line underline-offset-2 hover:decoration-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const MARK = 'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium text-content';

/** One fact about a committee: its label above, its words below. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-content">{children}</dd>
    </div>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => (
  <span className="text-muted">{children}</span>
);

/**
 * One committee in the register: its name and purpose, its chair and
 * members, its terms of reference (only when the reader may open them),
 * the day they are next reviewed, its next meeting (linked to it) and how
 * many meetings it has held. Owners and admins edit it, or remove
 * it after being asked; `onRemoved` moves focus once it is gone.
 */
export function CommitteeCard({
  workspaceId,
  committee,
  canManage,
  onRemoved,
}: {
  workspaceId: string;
  committee: Committee;
  canManage: boolean;
  onRemoved: () => void;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<'read' | 'edit' | 'remove'>('read');
  const remove = useRemoveCommittee(workspaceId);
  const { name } = committee;
  const anchor = `committee-${committee.id}`;
  if (mode === 'edit') {
    return (
      <li id={anchor} className="scroll-mt-20">
        <CommitteeForm
          workspaceId={workspaceId}
          committee={committee}
          onDone={() => setMode('read')}
        />
      </li>
    );
  }
  return (
    <li
      id={anchor}
      data-committee={committee.id}
      className="scroll-mt-20 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="break-words text-sm font-medium text-content">{name}</h3>
          {committee.purpose ? (
            <p className="mt-0.5 whitespace-pre-line break-words text-sm text-muted">
              {committee.purpose}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1">
          {committee.mine ? (
            <span className={`${MARK} bg-accent/15`}>{t('committees.mine')}</span>
          ) : null}
          {committee.reviewDue ? (
            <span className={`${MARK} bg-accent/10`}>{t('committees.reviewDue')}</span>
          ) : null}
        </div>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
        <Fact label={t('committees.chair')}>
          {committee.chair ? committee.chair.name : <Quiet>{t('committees.noChair')}</Quiet>}
        </Fact>
        <Fact label={t('committees.members')}>
          {committee.members.length > 0 ? (
            committee.members.map((member) => member.name).join(', ')
          ) : (
            <Quiet>{t('committees.noMembers')}</Quiet>
          )}
        </Fact>
        <Fact label={t('committees.terms')}>
          {committee.termsDocument ? (
            <Link href={documentHref(workspaceId, committee.termsDocument.id)} className={LINK}>
              {committee.termsDocument.title}
            </Link>
          ) : (
            <Quiet>{t('committees.noTerms')}</Quiet>
          )}
        </Fact>
        <Fact label={t('committees.review')}>
          {committee.termsReviewOn ? (
            <span className="tabular-nums">{reviewDay(committee.termsReviewOn)}</span>
          ) : (
            <Quiet>{t('committees.noReview')}</Quiet>
          )}
        </Fact>
        <Fact label={t('committees.nextMeeting')}>
          {committee.nextMeeting ? (
            <Link
              href={`/workspaces/${workspaceId}/meetings#meeting-${committee.nextMeeting.id}`}
              className={LINK}
            >
              {t('committees.nextMeetingLink', {
                title: committee.nextMeeting.title,
                day: formatDay(committee.nextMeeting.startsAt),
              })}
            </Link>
          ) : (
            <Quiet>{t('committees.noNextMeeting')}</Quiet>
          )}
        </Fact>
        <Fact label={t('committees.held')}>
          <span className="tabular-nums">{committee.heldCount}</span>
        </Fact>
      </dl>
      {canManage && mode === 'remove' ? (
        <div className="mt-3 space-y-2 border-t border-line/60 pt-3">
          <p className="text-sm text-content">{t('committees.removeAsk', { name })}</p>
          <div className="flex flex-wrap gap-1">
            <Button
              size="sm"
              variant="danger"
              disabled={remove.isPending}
              aria-label={t('committees.removeYesNamed', { name })}
              onClick={() => remove.mutate(committee.id, { onSuccess: onRemoved })}
            >
              {t('committees.removeYes')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode('read')}>
              {t('committees.keep')}
            </Button>
          </div>
        </div>
      ) : null}
      {canManage && mode === 'read' ? (
        <div className="mt-3 flex flex-wrap gap-1 border-t border-line/60 pt-2">
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('committees.editNamed', { name })}
            onClick={() => setMode('edit')}
          >
            {t('committees.edit')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('committees.removeNamed', { name })}
            onClick={() => setMode('remove')}
          >
            {t('committees.remove')}
          </Button>
        </div>
      ) : null}
      {remove.isError ? (
        <div className="mt-2">
          <InlineError>{t('committees.removeFailed')}</InlineError>
        </div>
      ) : null}
    </li>
  );
}
