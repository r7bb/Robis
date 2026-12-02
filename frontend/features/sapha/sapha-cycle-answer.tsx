'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { boardHref, issueHref } from '../../lib/links.ts';
import { addedLine, carriedChip, daysLeftLine } from '../cycles/cycle-days.ts';
import { cyclesOn, hoursLeft } from './cycle-answer-model.ts';

const UNDER_WAY = new Set(['IN_PROGRESS', 'IN_REVIEW']);

/**
 * How the cycle running now is going, on the board named or on each board
 * with one: done of planned, the days left, and the first few issues still
 * open, work under way marked, each a link. Asked what keeps slipping, it
 * says instead how much was carried on from earlier cycles; asked how many
 * hours are left, the estimated work still to do.
 */
export function CycleAnswer({
  workspaceId,
  board,
  slipping = false,
  hours = false,
  onClose,
}: {
  workspaceId: string;
  board: string | null;
  slipping?: boolean;
  hours?: boolean;
  onClose: () => void;
}) {
  const today = localToday();
  const answer = useQuery({
    queryKey: ['cycles-current', workspaceId, today],
    queryFn: () => call(contracts['cycles.current'], { params: { workspaceId }, query: { today } }),
    retry: false,
  });
  if (answer.isPending) return <p className="text-sm text-faint">Looking…</p>;
  if (answer.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {(answer.error as Error).message}
      </p>
    );
  }
  const found = cyclesOn(answer.data.cycles, board);
  if (slipping && found.length > 0) {
    return <SlippingAnswer workspaceId={workspaceId} cycles={found} onClose={onClose} />;
  }
  if (hours && found.length > 0) {
    return <HoursAnswer workspaceId={workspaceId} cycles={found} onClose={onClose} />;
  }
  if (found.length === 0) {
    return (
      <p role="status" className="text-base text-content">
        {board ? `No cycle is running on ${board} today.` : 'No board has a cycle running today.'}
      </p>
    );
  }

  return (
    <div role="status" className="space-y-4">
      {found.map((cycle) => {
        const counted = cycle.total - cycle.canceled;
        const left = cycle.total - cycle.done - cycle.canceled;
        return (
          <div key={cycle.id} className="space-y-1.5">
            <p className="text-base text-content">
              {cycle.name}
              <span className="text-sm text-faint"> on {cycle.projectName}</span>
            </p>
            <p className="text-sm text-muted">
              {cycle.done} of {counted} done · {daysLeftLine(today, cycle.endsOn)}
              {addedLine(cycle.added)}
              {left > 0 ? ` · ${left} still open` : ''}
            </p>
            {cycle.open.length > 0 ? (
              <ul className="space-y-1">
                {cycle.open.map((issue) => (
                  <li key={issue.id} className="text-sm">
                    <Link
                      href={issueHref(workspaceId, issue.id)}
                      onClick={onClose}
                      className="text-content hover:underline"
                    >
                      <span className="mr-1.5 font-mono text-xs text-faint">{issue.key}</span>
                      {issue.title}
                      {UNDER_WAY.has(issue.status) ? (
                        <span className="ml-1.5 text-xs text-faint">under way</span>
                      ) : null}
                      {issue.carriedOver > 0 ? (
                        <span className="ml-1.5 text-xs text-amber-300">
                          {carriedChip(issue.carriedOver, false)}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            <Link
              href={boardHref(workspaceId, cycle.projectId, { filter: { cycleId: cycle.id } })}
              onClick={onClose}
              className="inline-block text-sm text-accent-soft hover:underline"
            >
              Show this cycle
            </Link>
          </div>
        );
      })}
    </div>
  );
}

type RunningCycle = ResponseOf<(typeof contracts)['cycles.current']>['cycles'][number];

/**
 * What keeps slipping in each running cycle: how many of its open issues were
 * carried on from earlier ones, the first few of them, and the board filtered
 * to all of them.
 */
function SlippingAnswer({
  workspaceId,
  cycles,
  onClose,
}: {
  workspaceId: string;
  cycles: readonly RunningCycle[];
  onClose: () => void;
}) {
  if (cycles.every((cycle) => cycle.carried === 0)) {
    return (
      <p role="status" className="text-base text-content">
        Nothing has been carried on from an earlier cycle. Every open issue is in its first.
      </p>
    );
  }
  return (
    <div role="status" className="space-y-4">
      {cycles
        .filter((cycle) => cycle.carried > 0)
        .map((cycle) => (
          <div key={cycle.id} className="space-y-1.5">
            <p className="text-base text-content">
              {cycle.name}
              <span className="text-sm text-faint"> on {cycle.projectName}</span>
            </p>
            <p className="text-sm text-muted">
              {cycle.carried} {cycle.carried === 1 ? 'issue' : 'issues'} carried on from earlier
              cycles
            </p>
            <ul className="space-y-1">
              {cycle.open
                .filter((issue) => issue.carriedOver > 0)
                .map((issue) => (
                  <li key={issue.id} className="text-sm">
                    <Link
                      href={issueHref(workspaceId, issue.id)}
                      onClick={onClose}
                      className="text-content hover:underline"
                    >
                      <span className="mr-1.5 font-mono text-xs text-faint">{issue.key}</span>
                      {issue.title}
                      <span className="ml-1.5 text-xs text-amber-300">
                        {carriedChip(issue.carriedOver, false)}
                      </span>
                    </Link>
                  </li>
                ))}
            </ul>
            <Link
              href={boardHref(workspaceId, cycle.projectId, {
                filter: { cycleId: cycle.id, carried: 'yes' },
              })}
              onClick={onClose}
              className="inline-block text-sm text-accent-soft hover:underline"
            >
              Show all carried work
            </Link>
          </div>
        ))}
    </div>
  );
}

/**
 * The estimated hours left in each running cycle, what is done of them and
 * the days to go, with how much open work has no estimate yet and a link to
 * the board showing just that work, to size it.
 */
function HoursAnswer({
  workspaceId,
  cycles,
  onClose,
}: {
  workspaceId: string;
  cycles: readonly RunningCycle[];
  onClose: () => void;
}) {
  const today = localToday();
  return (
    <div role="status" className="space-y-4">
      {cycles.map((cycle) => {
        const said = hoursLeft(cycle);
        return (
          <div key={cycle.id} className="space-y-1.5">
            <p className="text-base text-content">
              {said.left}
              <span className="text-sm text-faint">
                {' '}
                in {cycle.name} on {cycle.projectName}
              </span>
            </p>
            <p className="text-sm text-muted">
              {said.done ? `${said.done} · ` : ''}
              {daysLeftLine(today, cycle.endsOn)}
            </p>
            {said.unsized ? <p className="text-sm text-muted">{said.unsized}.</p> : null}
            {cycle.unestimatedOpen > 0 ? (
              <Link
                href={boardHref(workspaceId, cycle.projectId, {
                  filter: { cycleId: cycle.id, estimate: 'none' },
                })}
                onClick={onClose}
                className="inline-block text-sm text-accent-soft hover:underline"
              >
                Show the work with no estimate
              </Link>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
