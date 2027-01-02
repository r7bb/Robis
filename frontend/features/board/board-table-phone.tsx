'use client';

import { ArrowsDownUpIcon } from '@phosphor-icons/react';
import { type Avatar as AvatarRef, TABLE_COLUMNS } from '@robis/shared';
import type { LocalIssue } from '@robis/sync';
import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TypeMark } from '../issue-types/type-icon.tsx';
import { BoardStatusBadge } from './board-status-badge.tsx';
import {
  Assignee,
  type GroupChoice,
  GroupHeading,
  GroupPick,
  PickBox,
  type Shared,
} from './board-table-parts.tsx';
import { SubIssueProgressMark } from './card-footer.tsx';
import {
  FoldAll,
  FoldedCount,
  type NestChoice,
  NestMark,
  NestPick,
  onNestKey,
  ParentFold,
} from './table-nest-ui.tsx';
import { columnName, nextTableSort, type TableColumn, type TableSort } from './table-sort.ts';

/**
 * The board's table on a phone, or beside the chat: a list, a row an issue
 * with its key, title, status and who has it, sorted from a choice above.
 */

/** The table on a phone: a row an issue, its key, title, status and who has it. */
export function PhoneList({
  rows,
  groups,
  sort,
  onSort,
  group,
  onGroup,
  nested,
  onNested,
  folded,
  onFold,
  ...item
}: Shared & GroupChoice & NestChoice & { sort: TableSort; onSort: (next: TableSort) => void }) {
  const list = 'divide-y divide-line/60 overflow-hidden rounded-lg border border-line bg-raised/50';
  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="min-w-0 sm:flex-1">
          <PhoneSort sort={sort} onSort={onSort} />
        </div>
        <div className="min-w-0 sm:flex-1">
          <GroupPick group={group} onGroup={onGroup} tall />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4">
        <NestPick nested={nested} onNested={onNested} tall />
        <FoldAll nest={item.nest} tall />
      </div>
      {groups ? (
        groups.map((part) => {
          const open = !folded.includes(part.key);
          return (
            <section key={part.key} aria-label={part.label} className="mt-4">
              <h3 className="mb-1.5 px-1 text-sm">
                <GroupHeading group={part} open={open} onFold={onFold} />
              </h3>
              {open ? (
                <ul className={list}>
                  {part.rows
                    .filter((issue) => !item.nest.away.has(issue.id))
                    .map((issue) => (
                      <PhoneItem key={issue.id} issue={issue} {...item} />
                    ))}
                </ul>
              ) : null}
            </section>
          );
        })
      ) : (
        <ul className={`mt-3 ${list}`}>
          {rows.map((issue) => (
            <PhoneItem key={issue.id} issue={issue} {...item} />
          ))}
        </ul>
      )}
    </>
  );
}

/** One issue in the phone's list. */
function PhoneItem({
  issue,
  workspaceId,
  avatars,
  peeked,
  onRowKey,
  onTitleClick,
  selecting,
  isSelected,
  onSelect,
  nest,
  progress,
}: Omit<Shared, 'rows' | 'groups' | 'folded' | 'onFold' | 'onOpen'> & { issue: LocalIssue }) {
  return (
    <li
      data-card={issue.id}
      data-status={issue.status}
      tabIndex={-1}
      aria-label={`${issue.key} ${issue.title}`}
      onKeyDown={(event) => {
        if (!onNestKey(event, issue.id, nest)) onRowKey(event, issue);
      }}
      className="flex min-h-14 items-center gap-3 px-3 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
    >
      {selecting ? <PickBox issue={issue} picked={isSelected(issue.id)} onPick={onSelect} /> : null}
      <NestMark place={nest.places.get(issue.id)} />
      <ParentFold id={issue.id} issueKey={issue.key} nest={nest} />
      <PhoneRow
        workspaceId={workspaceId}
        issue={issue}
        avatars={avatars}
        peeked={peeked}
        onClick={onTitleClick}
        marks={
          <>
            <SubIssueProgressMark progress={progress.get(issue.id)} />
            <FoldedCount id={issue.id} nest={nest} />
          </>
        }
      />
    </li>
  );
}

function PhoneRow({
  workspaceId,
  issue,
  avatars,
  peeked,
  onClick,
  marks,
}: {
  workspaceId: string;
  issue: LocalIssue;
  avatars: ReadonlyMap<string, AvatarRef>;
  peeked: string | null;
  onClick: (event: MouseEvent, id: string) => void;
  /** Its sub-issues done of all, and how many are folded under it, if any. */
  marks: ReactNode;
}) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 font-mono text-[0.625rem] text-faint">
          <TypeMark workspaceId={workspaceId} typeId={issue.typeId} size={11} />
          {issue.key}
          {marks}
        </span>
        <span data-morph-title className="block truncate text-sm text-content">
          {issue.title}
        </span>
      </span>
      <BoardStatusBadge workspaceId={workspaceId} issue={issue} />
      <Assignee issue={issue} avatars={avatars} />
    </>
  );
  const row = 'flex min-w-0 flex-1 items-center gap-3 py-2.5';
  if (issue.pending) return <span className={row}>{body}</span>;
  return (
    <Link
      href={`/workspaces/${workspaceId}/issues/${issue.id}`}
      onClick={(event) => onClick(event, issue.id)}
      aria-current={peeked === issue.id || undefined}
      className={`${row} focus-visible:outline-none`}
    >
      {body}
    </Link>
  );
}

/** With no headers to press, the phone's sort: a column, and which way. */
function PhoneSort({ sort, onSort }: { sort: TableSort; onSort: (next: TableSort) => void }) {
  const { t, locale } = useT();
  return (
    <div className="flex items-center gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted">
        <span className="w-16 shrink-0">{t('table.sortBy')}</span>
        <select
          value={sort?.column ?? ''}
          onChange={(event) => {
            const column = event.target.value as TableColumn | '';
            onSort(column ? nextTableSort(null, column) : null);
          }}
          className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-3.5 text-sm text-content focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <option value="">{t('table.boardOrder')}</option>
          {TABLE_COLUMNS.map((column) => (
            <option key={column} value={column}>
              {columnName(column, locale)}
            </option>
          ))}
        </select>
      </label>
      {sort ? (
        <button
          type="button"
          onClick={() => onSort({ ...sort, direction: sort.direction === 'asc' ? 'desc' : 'asc' })}
          aria-label={t(sort.direction === 'asc' ? 'table.reverseAsc' : 'table.reverseDesc')}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <ArrowsDownUpIcon size={18} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
