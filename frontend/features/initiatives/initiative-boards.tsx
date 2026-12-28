'use client';

import { HourglassIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { UpdateHealth } from '../projects/update-health.tsx';
import { boardsToAdd } from './initiative-model.ts';
import { ProgressLine } from './initiative-parts.tsx';
import { type InitiativeDetail, initiativesKey } from './use-initiatives.ts';

type Board = InitiativeDetail['projects'][number];

/**
 * An initiative's boards, each with how far along it is and how it last
 * said it was going, a link to the board, and for those who may, Remove;
 * then a picker to add another of the workspace's boards.
 */
export function InitiativeBoards({
  workspaceId,
  initiativeId,
  boards,
  canEdit,
}: {
  workspaceId: string;
  initiativeId: string;
  boards: readonly Board[];
  canEdit: boolean;
}) {
  const { t, plural } = useT();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: initiativesKey(workspaceId) });
  const remove = useMutation({
    mutationFn: (projectId: string) =>
      call(contracts['initiatives.removeProject'], {
        params: { workspaceId, initiativeId, projectId },
      }),
    onSuccess: refresh,
  });

  return (
    <section aria-labelledby="initiative-boards-heading" className="mt-10">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="initiative-boards-heading" className="text-sm font-semibold text-content">
          {t('nav.boards')}
        </h2>
        {boards.length > 0 ? (
          <span className="text-xs tabular-nums text-faint">
            {plural('initiative.boards', boards.length)}
          </span>
        ) : null}
      </div>
      {boards.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-5 text-pretty text-sm leading-relaxed text-muted">
          {t('initiative.noBoardsIn')}{' '}
          {canEdit ? t('initiative.addHint') : t('initiative.othersAdd')}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line/60 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
          {boards.map((board) => (
            <li key={board.id} className="px-4 py-3 sm:px-5">
              <BoardRow
                workspaceId={workspaceId}
                board={board}
                canEdit={canEdit}
                removing={remove.isPending && remove.variables === board.id}
                onRemove={() => remove.mutate(board.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {remove.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {(remove.error as Error).message}
        </p>
      ) : null}
      {canEdit ? (
        <AddBoard
          workspaceId={workspaceId}
          initiativeId={initiativeId}
          boards={boards}
          onAdded={refresh}
        />
      ) : null}
    </section>
  );
}

function BoardRow({
  workspaceId,
  board,
  canEdit,
  removing,
  onRemove,
}: {
  workspaceId: string;
  board: Board;
  canEdit: boolean;
  removing: boolean;
  onRemove: () => void;
}) {
  const { t } = useT();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link
          href={boardHref(workspaceId, board.id)}
          className="min-w-0 max-w-full truncate text-sm font-medium text-content hover:underline"
        >
          <span className="mr-1.5 font-mono text-xs font-normal text-faint">{board.key}</span>
          {board.name}
        </Link>
        {board.archived ? (
          <span className="text-[0.6875rem] text-faint">{t('initiative.archived')}</span>
        ) : null}
        {board.waitsOn.length > 0 ? (
          <span className="inline-flex min-w-0 items-center gap-1 text-[0.6875rem] text-amber-300">
            <HourglassIcon size={12} aria-hidden="true" className="shrink-0" />
            <span className="truncate">
              {t('initiative.waitsOn', {
                names: board.waitsOn.map((other) => other.name).join(', '),
              })}
            </span>
          </span>
        ) : null}
        <span className="ml-auto flex shrink-0 items-center gap-3">
          {board.health ? (
            <UpdateHealth health={board.health} />
          ) : (
            <span className="text-[0.6875rem] text-faint">{t('initiative.noRecentUpdate')}</span>
          )}
          {canEdit ? (
            <button
              type="button"
              onClick={onRemove}
              disabled={removing}
              aria-label={t('initiative.removeBoard', { name: board.name })}
              className="rounded px-1 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
            >
              {t('initiative.remove')}
            </button>
          ) : null}
        </span>
      </div>
      <div className="mt-2">
        <ProgressLine closed={board.issuesClosed} total={board.issuesTotal} />
      </div>
    </div>
  );
}

/** One of the workspace's other boards, picked and added. */
function AddBoard({
  workspaceId,
  initiativeId,
  boards,
  onAdded,
}: {
  workspaceId: string;
  initiativeId: string;
  boards: readonly Board[];
  onAdded: () => Promise<unknown>;
}) {
  const { t } = useT();
  const [picked, setPicked] = useState('');
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const add = useMutation({
    mutationFn: (projectId: string) =>
      call(contracts['initiatives.addProject'], {
        params: { workspaceId, initiativeId },
        body: { projectId },
      }),
    onSuccess: async () => {
      setPicked('');
      await onAdded();
    },
  });
  const choices = boardsToAdd(projects.data?.projects ?? [], boards);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (picked && !add.isPending) add.mutate(picked);
  }

  if (projects.isSuccess && choices.length === 0) {
    return (
      <p className="mt-3 text-xs text-faint">
        {boards.length > 0 ? t('initiative.everyBoardIn') : t('initiative.noBoardsToAdd')}
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('initiative.addBoard')}
      className="mt-3 flex flex-wrap items-center gap-2"
    >
      <select
        value={picked}
        onChange={(event) => setPicked(event.target.value)}
        aria-label={t('initiative.boardToAdd')}
        className="h-9 min-w-0 flex-1 basis-56 rounded-md border border-line bg-surface px-2 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:flex-none sm:text-sm"
      >
        <option value="">{t('initiative.addBoardChoice')}</option>
        {choices.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
      <button
        type="submit"
        disabled={!picked || add.isPending}
        className="h-9 whitespace-nowrap rounded-md border border-line px-3 text-sm font-medium text-content transition-colors hover:bg-content/5 disabled:opacity-50"
      >
        {add.isPending ? t('initiative.adding') : t('initiative.add')}
      </button>
      {add.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(add.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
