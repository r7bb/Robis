'use client';

import { CaretRightIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../../lib/links.ts';
import { formatDay } from '../../../lib/time.ts';
import {
  type ActionsArising,
  type ArisingAction,
  actionMark,
  MARK_LABEL,
  MARK_PILL,
} from './actions-arising-model.ts';
import { useActionsArising } from './use-agenda.ts';

const LINK =
  'inline-flex min-h-6 items-center rounded tabular-nums text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** How many are open and done, such as 3 open, 2 done; none open when neither. */
export function useCountsLine() {
  const { t, plural } = useT();
  return ({ open, done }: ActionsArising['counts']) => {
    const parts = [
      open > 0 ? plural('meetingActions.open', open) : null,
      done > 0 ? plural('meetingActions.done', done) : null,
    ].filter((part): part is string => part !== null);
    return parts.length > 0 ? parts.join(', ') : t('meetingActions.noneOpen');
  };
}

/**
 * Actions from the last meeting, above the agenda's items: a quiet
 * disclosure saying how many are open and done, opening onto each action
 * with how it stands and its issue's key. Nothing shows while no earlier
 * meeting has follow-ups.
 */
export function ActionsArisingDisclosure({
  workspaceId,
  meetingId,
}: {
  workspaceId: string;
  meetingId: string;
}) {
  const { t } = useT();
  const counts = useCountsLine();
  const answer = useActionsArising(workspaceId, meetingId);
  if (answer.isError) {
    return (
      <p role="alert" className="text-xs text-danger-soft">
        {t('meetingActions.loadFailed')}
      </p>
    );
  }
  const previous = answer.data?.previous;
  if (!answer.data || !previous) return null;
  return (
    <details className="group rounded-md border border-line/60 bg-content/[0.02] px-2.5 py-1.5">
      <summary className="-mx-1 flex min-h-6 cursor-pointer list-none flex-wrap items-center gap-x-2 rounded px-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1 font-medium text-content">
          <CaretRightIcon
            aria-hidden="true"
            className="size-3 shrink-0 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none"
          />
          {t('meetingActions.heading')}
        </span>
        <span className="whitespace-nowrap tabular-nums text-muted">
          {counts(answer.data.counts)}
        </span>
      </summary>
      <p className="mt-1.5 text-[0.6875rem] text-faint">
        {t('meetingActions.from', { title: previous.title, date: formatDay(previous.startsAt) })}
      </p>
      <ul className="mt-2 space-y-2">
        {answer.data.actions.map((action) => (
          <ActionRow key={action.line} workspaceId={workspaceId} action={action} />
        ))}
      </ul>
    </details>
  );
}

/** One action: how it stands, its words, then its issue's key, whose it is, or why it shows no more. */
function ActionRow({ workspaceId, action }: { workspaceId: string; action: ArisingAction }) {
  const { t } = useT();
  const mark = actionMark(action);
  const { issue } = action;
  return (
    <li className="flex items-baseline gap-2">
      <span
        className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[0.6875rem] font-medium ${MARK_PILL[mark]}`}
      >
        {t(MARK_LABEL[mark])}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`break-words text-sm ${mark === 'canceled' ? 'text-muted line-through' : 'text-content'}`}
        >
          {action.text}
        </p>
        {issue ? (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.6875rem] text-muted">
            {issue.state === 'hidden' ? (
              <span>{t('meetingActions.hidden')}</span>
            ) : issue.state === 'missing' ? (
              <span>{t('meetingActions.missing', { key: issue.key })}</span>
            ) : (
              <>
                <Link href={issueHref(workspaceId, issue.id)} className={LINK}>
                  {issue.key}
                </Link>
                {issue.assignee ? <span>{issue.assignee.name}</span> : null}
                {issue.finishedSince ? <span>{t('meetingActions.doneSince')}</span> : null}
              </>
            )}
          </p>
        ) : null}
      </div>
    </li>
  );
}
