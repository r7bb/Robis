'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/** Counts worth a tile, in the order shown; a nought is left out. */
const TILES = [
  ['issuesDone', 'week.issuesDone'],
  ['answered', 'week.answered'],
  ['meetingsHeld', 'week.meetingsHeld'],
  ['documentsChanged', 'week.documentsChanged'],
  ['messages', 'week.messages'],
] as const;

/**
 * The team's week, on the feed beside project health: the last seven days
 * across the whole workspace, as a few numbers and who finished most. Quiet
 * when nothing happened, so a new workspace is not shown a row of noughts.
 */
export function TeamWeek({ workspaceId }: { workspaceId: string }) {
  const { t, plural } = useT();
  const week = useQuery({
    queryKey: ['team-week', workspaceId],
    queryFn: () => call(contracts['feed.week'], { params: { workspaceId } }),
    staleTime: 5 * 60_000,
  });
  if (!week.data) return null;
  const tiles = TILES.filter(([key]) => week.data[key] > 0);
  if (tiles.length === 0) return null;
  const { finishers, issuesOpened, threadsStarted } = week.data;

  return (
    <section
      aria-labelledby="team-week-heading"
      className="mt-4 rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
    >
      <h2 id="team-week-heading" className="text-sm font-medium text-muted">
        {t('week.title')}
      </h2>
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map(([key, words]) => (
          // Number above its words, so the tile reads "1 document changed";
          // the term stays first in the markup, as a description list needs.
          <div key={key} className="flex flex-col-reverse rounded-lg bg-surface px-3 py-2">
            <dt className="text-[0.6875rem] text-faint">{plural(words, week.data[key])}</dt>
            <dd className="text-lg font-semibold tabular-nums text-content">{week.data[key]}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-faint">
        {finishers.length > 0
          ? `${t('week.finishing', { names: finishers.map((f) => `${f.name} (${f.done})`).join(', ') })} `
          : ''}
        {issuesOpened > 0 ? plural('week.opened', issuesOpened) : ''}
        {issuesOpened > 0 && threadsStarted > 0 ? ` ${t('week.and')} ` : ''}
        {threadsStarted > 0 ? plural('week.started', threadsStarted) : ''}
        {issuesOpened > 0 || threadsStarted > 0 ? ` ${t('week.lastSeven')}` : ''}
      </p>
    </section>
  );
}
