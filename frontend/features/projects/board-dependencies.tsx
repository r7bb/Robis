'use client';

import { WarningIcon } from '@phosphor-icons/react';
import { BOARD_DEPENDENCIES_MAX, contracts, dependencyWarning, isFinished } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { ROW_OF_TOOLS, TOOL_BUTTON } from '../board/board-classes.ts';
import {
  boardsToLink,
  type Dependencies,
  type LinkedBoard,
  warningLine,
  warningLines,
} from './dependency-words.ts';
import { UpdateHealth } from './update-health.tsx';

const dependenciesKey = (workspaceId: string, projectId: string) =>
  ['board-dependencies', workspaceId, projectId] as const;

/**
 * The boards a board waits on and the boards waiting on it: their names in
 * one quiet line above the board, with a warning under it when a board it
 * waits on looks late; every one of them when opened, with how each is
 * going, to add or remove. With none there is no line; Waits on, among the
 * board's actions, opens it to add the first.
 */
export function BoardDependencies({
  workspaceId,
  projectId,
  canEdit,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  projectId: string;
  /** May add and remove links: whoever may change the board. */
  canEdit: boolean;
  /** Whether every link shows: kept by the board, whose actions open it too. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, locale } = useT();
  const deps = useQuery({
    queryKey: dependenciesKey(workspaceId, projectId),
    queryFn: () =>
      call(contracts['boardDependencies.list'], { params: { workspaceId, projectId } }),
  });
  const waitsOn = deps.data?.waitsOn ?? [];
  const holdingUp = deps.data?.holdingUp ?? [];
  if (!open && waitsOn.length === 0 && holdingUp.length === 0) return null;
  const today = localToday();
  const nextOn = deps.data?.nextOn ?? null;
  const warnings = open ? [] : warningLines(waitsOn, nextOn, today, locale);

  return (
    <div>
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 text-xs">
        {open ? (
          <span className="text-muted">{t('dependency.title')}</span>
        ) : (
          <>
            <Names label={t('dependency.title')} boards={waitsOn} workspaceId={workspaceId} />
            <Names label={t('dependency.holdingUp')} boards={holdingUp} workspaceId={workspaceId} />
          </>
        )}
        <span className={ROW_OF_TOOLS}>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => onOpenChange(!open)}
            className={TOOL_BUTTON}
          >
            {t(open ? 'dependency.hide' : 'dependency.details')}
          </button>
        </span>
      </div>
      {warnings.length > 0 ? (
        <ul className="mb-1 space-y-0.5">
          {warnings.map((warning) => (
            <li key={warning.id} className="flex items-start gap-1.5 text-xs text-amber-300">
              <WarningIcon size={13} aria-hidden="true" className="mt-px shrink-0" />
              <span>{warning.line}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <section
          aria-label={t('dependency.label')}
          className="mt-1 mb-2 space-y-4 rounded-lg border border-line bg-raised p-3"
        >
          <LinkList
            workspaceId={workspaceId}
            projectId={projectId}
            heading={t('dependency.title')}
            empty={t('dependency.noneWaited')}
            boards={waitsOn}
            nextOn={nextOn}
            today={today}
            side="waitsOn"
            canEdit={canEdit}
          />
          {canEdit ? (
            <AddDependency workspaceId={workspaceId} projectId={projectId} linked={deps.data} />
          ) : null}
          <LinkList
            workspaceId={workspaceId}
            projectId={projectId}
            heading={t('dependency.holdingUp')}
            empty={t('dependency.noneHeld')}
            boards={holdingUp}
            nextOn={nextOn}
            today={today}
            side="holdingUp"
            canEdit={canEdit}
          />
        </section>
      ) : null}
    </div>
  );
}

/** "Waits on Brand refresh, Logo", each a link to its board. */
function Names({
  label,
  boards,
  workspaceId,
}: {
  label: string;
  boards: readonly LinkedBoard[];
  workspaceId: string;
}) {
  if (boards.length === 0) return null;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
      <span className="text-muted">{label}</span>
      {boards.map((board, place) => (
        <span key={board.id} className="min-w-0 truncate">
          <Link
            href={boardHref(workspaceId, board.id)}
            className={`font-medium underline-offset-4 hover:underline ${
              isFinished(board) ? 'text-faint' : 'text-content'
            }`}
          >
            {board.name}
          </Link>
          {place < boards.length - 1 ? <span className="text-faint">,</span> : null}
        </span>
      ))}
    </span>
  );
}

function LinkList({
  workspaceId,
  projectId,
  heading,
  empty,
  boards,
  nextOn,
  today,
  side,
  canEdit,
}: {
  workspaceId: string;
  projectId: string;
  heading: string;
  empty: string;
  boards: readonly LinkedBoard[];
  nextOn: string | null;
  today: string;
  side: 'waitsOn' | 'holdingUp';
  canEdit: boolean;
}) {
  return (
    <div>
      <h3 className="text-xs font-medium text-content">{heading}</h3>
      {boards.length === 0 ? (
        <p className="mt-1 text-xs text-faint">{empty}</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {boards.map((board) => (
            <LinkRow
              key={board.id}
              workspaceId={workspaceId}
              projectId={projectId}
              board={board}
              // Only a board waited on can hold this one up.
              warning={side === 'waitsOn' ? { nextOn, today } : null}
              side={side}
              canEdit={canEdit}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** A linked board: its name, where it stands, how it last said it was going, and Remove. */
function LinkRow({
  workspaceId,
  projectId,
  board,
  warning,
  side,
  canEdit,
}: {
  workspaceId: string;
  projectId: string;
  board: LinkedBoard;
  warning: { nextOn: string | null; today: string } | null;
  side: 'waitsOn' | 'holdingUp';
  canEdit: boolean;
}) {
  const { t, plural, locale } = useT();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['boardDependencies.remove'], {
        params: { workspaceId, projectId, otherId: board.id },
      }),
    onSuccess: (answer) =>
      queryClient.setQueryData(dependenciesKey(workspaceId, projectId), answer),
  });
  const line = warning
    ? warningLine(board.name, dependencyWarning(board, warning.nextOn, warning.today), locale)
    : null;
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link
          href={boardHref(workspaceId, board.id)}
          className="min-w-0 max-w-full truncate text-sm font-medium text-content underline-offset-4 hover:underline"
        >
          <span className="mr-1.5 font-mono text-xs font-normal text-faint">{board.key}</span>
          {board.name}
        </Link>
        <span className="text-[0.6875rem] tabular-nums text-faint">
          {board.archived
            ? t('dependency.archived')
            : isFinished(board)
              ? t('dependency.finished')
              : plural('dependency.open', board.openIssues)}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-3">
          {board.health ? (
            <UpdateHealth health={board.health} />
          ) : (
            <span className="text-[0.6875rem] text-faint">{t('dependency.noUpdate')}</span>
          )}
          {canEdit ? (
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              aria-label={t(
                side === 'waitsOn' ? 'dependency.stopWaiting' : 'dependency.stopHolding',
                {
                  name: board.name,
                },
              )}
              className={TOOL_BUTTON}
            >
              {t('dependency.remove')}
            </button>
          ) : null}
        </span>
      </div>
      {line ? (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-300">
          <WarningIcon size={13} aria-hidden="true" className="mt-px shrink-0" />
          <span>{line}</span>
        </p>
      ) : null}
      {remove.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {t('dependency.notChanged')}
        </p>
      ) : null}
    </li>
  );
}

/** Why a link was not made, in the reader's language. */
function refusalKey(error: unknown) {
  if (error instanceof ApiError && error.code === 'dependency_loop') return 'dependency.loop';
  if (error instanceof ApiError && error.code === 'too_many') return 'dependency.tooMany';
  return 'dependency.notChanged';
}

/** Another of the workspace's boards, picked and waited on. */
function AddDependency({
  workspaceId,
  projectId,
  linked,
}: {
  workspaceId: string;
  projectId: string;
  linked: Dependencies | undefined;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState('');
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const add = useMutation({
    mutationFn: (blockerId: string) =>
      call(contracts['boardDependencies.add'], {
        params: { workspaceId, projectId },
        body: { blockerId },
      }),
    onSuccess: (answer) => {
      setPicked('');
      queryClient.setQueryData(dependenciesKey(workspaceId, projectId), answer);
    },
  });
  const choices = boardsToLink(projects.data?.projects ?? [], projectId, linked);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (picked && !add.isPending) add.mutate(picked);
  }

  if (projects.isSuccess && choices.length === 0) {
    return <p className="text-xs text-faint">{t('dependency.noBoardsToAdd')}</p>;
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('dependency.addLabel')}
      className="flex flex-wrap items-center gap-2"
    >
      <select
        value={picked}
        onChange={(event) => setPicked(event.target.value)}
        aria-label={t('dependency.boardToAdd')}
        className="h-9 min-w-0 flex-1 basis-56 rounded-md border border-line bg-surface px-2 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-8 sm:flex-none sm:text-xs"
      >
        <option value="">{t('dependency.pick')}</option>
        {choices.map((board) => (
          <option key={board.id} value={board.id}>
            {board.archived ? t('dependency.archivedChoice', { name: board.name }) : board.name}
          </option>
        ))}
      </select>
      <button
        type="submit"
        disabled={!picked || add.isPending}
        className="h-9 whitespace-nowrap rounded-md border border-line px-3 text-sm font-medium text-content transition-colors hover:bg-content/5 disabled:opacity-50 sm:h-8 sm:text-xs"
      >
        {add.isPending ? t('dependency.adding') : t('dependency.add')}
      </button>
      {add.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {t(refusalKey(add.error), { max: BOARD_DEPENDENCIES_MAX })}
        </p>
      ) : null}
    </form>
  );
}
