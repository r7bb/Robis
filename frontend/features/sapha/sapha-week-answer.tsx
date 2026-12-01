'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { boardHref, issueHref } from '../../lib/links.ts';
import { cyclesOn } from './cycle-answer-model.ts';
import { issuesWord, weekLine } from './week-answer-model.ts';

type Group = ResponseOf<(typeof contracts)['boards.week']>['boards'][number]['shipped'];

/**
 * How the last seven days went, on the board named or on each board with
 * anything to say: what shipped, what slipped past its due day, and what is
 * blocked, a few of each named and linked. From the board's own data;
 * nothing is sent to any model.
 */
export function WeekAnswer({
  workspaceId,
  board,
  onClose,
}: {
  workspaceId: string;
  board: string | null;
  onClose: () => void;
}) {
  const today = localToday();
  const answer = useQuery({
    queryKey: ['boards-week', workspaceId, today],
    queryFn: () => call(contracts['boards.week'], { params: { workspaceId }, query: { today } }),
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
  const found = cyclesOn(answer.data.boards, board);
  if (found.length === 0) {
    return (
      <p role="status" className="text-base text-content">
        {board
          ? `Nothing moved on ${board} in the last seven days, or no board goes by that name.`
          : 'A quiet week: nothing shipped, slipped or was filed on any board.'}
      </p>
    );
  }
  return (
    <div role="status" className="space-y-4">
      <p className="text-xs text-faint">The last seven days, to today.</p>
      {found.map((week) => (
        <div key={week.projectId} className="space-y-1.5">
          <p className="text-base text-content">{week.projectName}</p>
          <p className="text-sm text-muted">{weekLine(week)}</p>
          <IssueList
            workspaceId={workspaceId}
            heading="Shipped"
            group={week.shipped}
            onClose={onClose}
          />
          <IssueList
            workspaceId={workspaceId}
            heading="Slipped past its day"
            group={week.slipped}
            onClose={onClose}
          />
          <IssueList
            workspaceId={workspaceId}
            heading="Blocked"
            group={week.blocked}
            onClose={onClose}
          />
          <Link
            href={boardHref(workspaceId, week.projectId)}
            onClick={onClose}
            className="inline-block text-sm text-accent-soft hover:underline"
          >
            Open {week.projectName}
          </Link>
        </div>
      ))}
    </div>
  );
}

function IssueList({
  workspaceId,
  heading,
  group,
  onClose,
}: {
  workspaceId: string;
  heading: string;
  group: Group;
  onClose: () => void;
}) {
  if (group.count === 0) return null;
  const more = group.count - group.issues.length;
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wide text-faint">{heading}</p>
      <ul className="mt-1 space-y-1">
        {group.issues.map((issue) => (
          <li key={issue.id} className="text-sm">
            <Link
              href={issueHref(workspaceId, issue.id)}
              onClick={onClose}
              className="text-content hover:underline"
            >
              <span className="mr-1.5 font-mono text-xs text-faint">{issue.key}</span>
              {issue.title}
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 ? <p className="mt-1 text-xs text-faint">and {issuesWord(more)} more</p> : null}
    </div>
  );
}
