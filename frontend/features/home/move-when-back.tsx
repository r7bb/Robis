'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { call, isRefusal } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';
import { type AwayMove, movedLine } from '../../lib/time-off.ts';
import { OVERVIEW_KEY } from './use-overview.ts';

/**
 * "Due while you are away", under your issues on the home: which of them
 * fall due on a day you said you are away, and one button that moves each of those
 * issues to the first working day you are back from that break, then says
 * what it did with an Undo that puts each due day back. One at a time, so
 * a failure part-way says how many moved and leaves the rest as they were.
 */

const QUIET_BUTTON =
  'rounded-md px-1.5 py-0.5 font-medium text-accent-soft underline-offset-2 transition hover:underline disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * Sets each issue's due day in turn. `done` took; `refused` were turned
 * down for good (no longer yours, or gone) and trying again will not help;
 * the rest failed on the way and may take on a second try.
 */
async function shift(
  moves: readonly AwayMove[],
  back: boolean,
): Promise<{ done: AwayMove[]; refused: number }> {
  const done: AwayMove[] = [];
  let refused = 0;
  for (const move of moves) {
    try {
      await call(contracts['issues.update'], {
        params: { workspaceId: move.workspaceId, issueId: move.id },
        body: { dueOn: back ? move.from : move.to },
      });
      done.push(move);
    } catch (error) {
      if (isRefusal(error)) refused += 1;
      // Otherwise left as it was; the words below say so.
    }
  }
  return { done, refused };
}

/** What did not move, and whether trying again could help. */
function missedLine(missed: number, refused: number, locale: Locale): string {
  const again = missed - refused;
  const parts = [
    refused ? ` ${translatePlural(locale, 'away.notYours', refused)}` : '',
    again ? ` ${translate(locale, 'away.tryAgain', { count: again })}` : '',
  ];
  return parts.join('');
}

export function DueWhileAwayNote({
  parts,
  moves,
}: {
  /** What to name, or null once none are due while away. */
  parts: { named: string[]; more: number } | null;
  moves: readonly AwayMove[];
}) {
  const queryClient = useQueryClient();
  const { t, plural, locale } = useT();
  const [moved, setMoved] = useState<AwayMove[] | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: ({ list, back }: { list: readonly AwayMove[]; back: boolean }) => shift(list, back),
    onSuccess: ({ done, refused }, { list, back }) => {
      const tail = missedLine(list.length - done.length, refused, locale);
      if (back) {
        setMoved(null);
        setSaid(`${plural('away.putBack', done.length)}${tail}`);
      } else {
        setMoved(done.length ? done : null);
        setSaid(`${done.length ? movedLine(done, locale) : t('away.nothingMoved')}${tail}`);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY }),
  });

  // Kept after the move, when none are due while away any more, so the
  // words and the Undo stay until the page is left.
  if (!parts && !said) return null;
  return (
    <p className="mt-3 text-xs text-muted">
      {parts ? (
        <>
          {t('away.dueWhileAway')}{' '}
          {parts.named.map((named, at) => (
            <span key={named}>
              {/* A key and its day on one line, never broken at the key's hyphen. */}
              <span className="whitespace-nowrap">{named}</span>
              {at < parts.named.length - 1 ? ', ' : ''}
            </span>
          ))}
          {parts.more ? t('away.andMore', { count: parts.more }) : ''}.{' '}
        </>
      ) : null}
      <span className="inline-flex flex-wrap items-center gap-x-1" aria-live="polite">
        {said ? <span>{said}</span> : null}
        {moved ? (
          <button
            type="button"
            className={QUIET_BUTTON}
            disabled={run.isPending}
            onClick={() => run.mutate({ list: moved, back: true })}
          >
            {t('away.undo')}
          </button>
        ) : moves.length ? (
          <button
            type="button"
            className={QUIET_BUTTON}
            disabled={run.isPending}
            onClick={() => run.mutate({ list: moves, back: false })}
          >
            {run.isPending ? t('away.moving') : t('away.moveWhenBack')}
          </button>
        ) : null}
      </span>
    </p>
  );
}
