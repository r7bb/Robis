'use client';

import { useT } from '../../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../../lib/time.ts';
import { useCountsLine } from './actions-arising.tsx';
import {
  type ActionsArising,
  type ArisingAction,
  actionMark,
  MARK_LABEL,
} from './actions-arising-model.ts';

/**
 * The actions from the last meeting in a meeting's pack, to print: which
 * meeting they come from, how many are open and done, and each action with
 * how it stands, its issue's key and whose it is. Left out while no
 * earlier meeting has follow-ups.
 */
export function PackActions({ arising }: { arising: ActionsArising | undefined }) {
  const { t } = useT();
  const counts = useCountsLine();
  const previous = arising?.previous;
  if (!arising || !previous) return null;
  return (
    <section aria-labelledby="pack-actions" className="mt-5">
      <h2 id="pack-actions" className="text-sm font-semibold text-content">
        {t('meetingActions.heading')}
      </h2>
      <p className="mt-0.5 text-xs text-muted">
        {t('meetingActions.from', { title: previous.title, date: formatDay(previous.startsAt) })}
        {' · '}
        <span className="tabular-nums">{counts(arising.counts)}</span>
      </p>
      <ul className="mt-2 space-y-1.5 text-sm text-content">
        {arising.actions.map((action) => (
          <li key={action.line} className="break-inside-avoid">
            <p className="break-words">{action.text}</p>
            <p className="break-words text-xs text-muted">{details(action, t).join(' · ')}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Translate = ReturnType<typeof useT>['t'];

/** What follows an action's words: how it stands, then its issue's key, whose it is, or why it shows no more. */
function details(action: ArisingAction, t: Translate): string[] {
  const mark = t(MARK_LABEL[actionMark(action)]);
  const { issue } = action;
  if (!issue) return [mark];
  if (issue.state === 'hidden') return [t('meetingActions.hidden')];
  if (issue.state === 'missing') return [t('meetingActions.missing', { key: issue.key })];
  return [
    mark,
    issue.key,
    issue.assignee?.name ?? null,
    issue.finishedSince ? t('meetingActions.doneSince') : null,
  ].filter((part): part is string => part !== null);
}
