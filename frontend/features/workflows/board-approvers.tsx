'use client';

import { type BoardApprover, contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';

/**
 * Who approves each board's workflow work: the weekly update draft is for
 * them, and the stale review chaser tells them on day 7. Projects have no
 * lead, so an admin names one per board; members read who it is.
 */

const KEY = (workspaceId: string) => ['workflow-approvers', workspaceId] as const;
const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content focus:border-accent-soft focus:outline-none sm:w-56';

function ApproverRow({
  workspaceId,
  board,
  people,
  canManage,
}: {
  workspaceId: string;
  board: BoardApprover;
  people: { userId: string; name: string }[];
  canManage: boolean;
}) {
  const client = useQueryClient();
  const set = useMutation({
    mutationFn: (userId: string | null) =>
      call(contracts['workflows.setApprover'], {
        params: { workspaceId, projectId: board.projectId },
        body: { userId },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY(workspaceId) }),
  });
  const id = `approver-${board.projectId}`;
  return (
    <li className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      {canManage ? (
        <label htmlFor={id} className="min-w-0 text-sm text-content">
          <span className="mr-2 font-mono text-xs text-faint">{board.key}</span>
          {board.name}
        </label>
      ) : (
        <span className="min-w-0 text-sm text-content">
          <span className="mr-2 font-mono text-xs text-faint">{board.key}</span>
          {board.name}
        </span>
      )}
      {canManage ? (
        <select
          id={id}
          className={FIELD}
          value={board.approver?.id ?? ''}
          disabled={set.isPending}
          onChange={(event) => set.mutate(event.target.value || null)}
        >
          <option value="">Nobody</option>
          {people.map((person) => (
            <option key={person.userId} value={person.userId}>
              {person.name}
            </option>
          ))}
        </select>
      ) : (
        <span className="text-sm text-muted">{board.approver?.name ?? 'Nobody yet'}</span>
      )}
      {set.isError ? <InlineError>{(set.error as Error).message}</InlineError> : null}
    </li>
  );
}

export function BoardApprovers({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  const boards = useQuery({
    queryKey: KEY(workspaceId),
    queryFn: () => call(contracts['workflows.approvers'], { params: { workspaceId } }),
  });
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
    enabled: canManage,
  });
  // Only someone who can decide approves: a person, not a guest.
  const people = (members.data?.members ?? []).filter(
    (member) => member.kind !== 'agent' && member.role !== 'GUEST',
  );
  const list = boards.data?.boards ?? [];

  return (
    <div className="space-y-2">
      <h3 id="approvers-heading" className="text-xs font-semibold text-faint">
        Who approves on each board
      </h3>
      <p className="max-w-[65ch] text-xs leading-relaxed text-faint">
        The weekly update draft waits for them to post it, and the review chaser tells them about a
        review still waiting after seven working days. With nobody named, the chaser stops at its
        comment.
      </p>
      {boards.isError ? (
        <p role="alert" className="text-sm text-muted">
          The boards could not be loaded. Try again in a moment.
        </p>
      ) : list.length === 0 ? (
        <p className="text-sm text-faint">{boards.data ? 'No boards yet.' : 'Loading…'}</p>
      ) : (
        <ul
          aria-labelledby="approvers-heading"
          className="divide-y divide-line rounded-xl border border-line bg-raised"
        >
          {list.map((board) => (
            <ApproverRow
              key={board.projectId}
              workspaceId={workspaceId}
              board={board}
              people={people}
              canManage={canManage}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
