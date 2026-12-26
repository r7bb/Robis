'use client';

import { type BlockSpan, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';

/**
 * Your blocks for one week, and making, moving and removing them. A move or
 * a removal shows at once and goes back if the server refuses it; a new
 * block shows once the server has it. What went wrong is kept as a code
 * for the page to put in words.
 */

type BlockList = ResponseOf<(typeof contracts)['timeBlocks.list']>;
export type PlanBlock = BlockList['blocks'][number];

/** A block's span in epoch milliseconds. */
export const spanOfBlock = (block: PlanBlock): BlockSpan & { id: string } => ({
  id: block.id,
  start: Date.parse(String(block.startsAt)),
  end: Date.parse(String(block.endsAt)),
});

const iso = (at: number) => new Date(at).toISOString();

const byStart = (a: PlanBlock, b: PlanBlock) =>
  Date.parse(String(a.startsAt)) - Date.parse(String(b.startsAt));

/** Why a change did not happen, as the page words it. */
export type PlanProblem = 'overlap' | 'week_full' | 'gone' | 'failed';

function problemOf(error: unknown): PlanProblem {
  if (error instanceof ApiError) {
    if (error.code === 'overlap' || error.code === 'week_full') return error.code;
    if (error.status === 404) return 'gone';
  }
  return 'failed';
}

export function usePlan(workspaceId: string, week: { from: Date; to: Date }) {
  const queryClient = useQueryClient();
  const key = ['time-blocks', workspaceId, week.from.toISOString()] as const;
  const [problem, setProblem] = useState<PlanProblem | null>(null);
  const blocks = useQuery({
    queryKey: key,
    queryFn: () =>
      call(contracts['timeBlocks.list'], {
        params: { workspaceId },
        query: { from: week.from.toISOString(), to: week.to.toISOString() },
      }),
  });

  const replace = (next: (list: PlanBlock[]) => PlanBlock[]) => {
    const before = queryClient.getQueryData<BlockList>(key);
    if (before) queryClient.setQueryData<BlockList>(key, { blocks: next(before.blocks) });
    return before;
  };
  const restore = (before: BlockList | undefined) => {
    if (before) queryClient.setQueryData(key, before);
  };
  const settle = () => queryClient.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: ({ issueId, span }: { issueId: string; span: BlockSpan }) =>
      call(contracts['timeBlocks.create'], {
        params: { workspaceId },
        body: { issueId, startsAt: iso(span.start), endsAt: iso(span.end) },
      }),
    onMutate: () => setProblem(null),
    onSuccess: ({ block }) => replace((list) => [...list, block].sort(byStart)),
    onError: (error) => setProblem(problemOf(error)),
    onSettled: settle,
  });

  const move = useMutation({
    mutationFn: ({ blockId, span }: { blockId: string; span: BlockSpan }) =>
      call(contracts['timeBlocks.update'], {
        params: { workspaceId, blockId },
        body: { startsAt: iso(span.start), endsAt: iso(span.end) },
      }),
    onMutate: ({ blockId, span }) => {
      setProblem(null);
      return replace((list) =>
        list
          .map((block) =>
            block.id === blockId
              ? { ...block, startsAt: iso(span.start), endsAt: iso(span.end) }
              : block,
          )
          .sort(byStart),
      );
    },
    onError: (error, _input, before) => {
      restore(before);
      setProblem(problemOf(error));
    },
    onSettled: settle,
  });

  const remove = useMutation({
    mutationFn: (blockId: string) =>
      call(contracts['timeBlocks.remove'], { params: { workspaceId, blockId } }),
    onMutate: (blockId) => {
      setProblem(null);
      return replace((list) => list.filter((block) => block.id !== blockId));
    },
    onError: (error, _input, before) => {
      // Gone already is what was wanted.
      if (problemOf(error) === 'gone') return;
      restore(before);
      setProblem(problemOf(error));
    },
    onSettled: settle,
  });

  return {
    blocks: blocks.data?.blocks ?? null,
    loadFailed: blocks.isError,
    problem,
    /** Say a problem found before asking the server, such as an overlap. */
    setProblem,
    create: (issueId: string, span: BlockSpan) => create.mutate({ issueId, span }),
    move: (blockId: string, span: BlockSpan) => move.mutate({ blockId, span }),
    remove: (blockId: string) => remove.mutate(blockId),
    creating: create.isPending,
  };
}
