'use client';

import { useId } from 'react';
import { InlineError } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { useScrollToHash } from '../../../lib/use-scroll-to-hash.ts';
import { TimePollCard } from './time-poll-card.tsx';
import { useTimePolls } from './use-time-polls.ts';

/**
 * The "find a time" polls you are asked to, above the meetings: open ones
 * first, then those closed lately. Nothing at all while there are none.
 */
export function TimePollsSection({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const headingId = useId();
  const polls = useTimePolls(workspaceId);
  const list = polls.data?.polls ?? [];
  // A link to one poll (from the inbox or an email) opens at it.
  useScrollToHash(list.length > 0);
  if (polls.isError) return <InlineError>{t('timePoll.loadFailed')}</InlineError>;
  if (list.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h2 id={headingId} className="text-xs font-medium text-muted">
        {t('timePoll.heading')}
      </h2>
      <ul className="space-y-3">
        {list.map((poll) => (
          <li key={poll.id} id={`time-poll-${poll.id}`} className="scroll-mt-24">
            <TimePollCard workspaceId={workspaceId} poll={poll} />
          </li>
        ))}
      </ul>
    </section>
  );
}
