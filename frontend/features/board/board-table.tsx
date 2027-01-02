'use client';

import { CaretDownIcon, CaretUpDownIcon, CaretUpIcon, ColumnsIcon } from '@phosphor-icons/react';
import { type BoardFieldLike, isClosed } from '@robis/shared';
import type { LocalIssue } from '@robis/sync';
import Link from 'next/link';
import { type MouseEvent, useId, useState } from 'react';
import { PriorityBadge } from '../../components/ui/badges.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import { cardEstimate } from '../../lib/estimate.ts';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useBoxSize } from '../../lib/use-box-size.ts';
import { TypeMark } from '../issue-types/type-icon.tsx';
import { fieldValueText } from '../issues/field-words.ts';
import { BoardStatusBadge } from './board-status-badge.tsx';
import {
  Assignee,
  type GroupChoice,
  GroupHeading,
  GroupPick,
  PickBox,
  type Shared,
} from './board-table-parts.tsx';
import { PhoneList } from './board-table-phone.tsx';
import { SubIssueProgressMark } from './card-footer.tsx';
import { HIDEABLE_COLUMNS, shownColumns } from './table-columns.ts';
import {
  FoldAll,
  FoldedCount,
  type NestChoice,
  NestMark,
  NestPick,
  onNestKey,
  ParentFold,
} from './table-nest-ui.tsx';
import { SNUG_CELLS } from './table-rows.ts';
import { SnugPick, useSnugRows } from './table-rows-ui.tsx';
import {
  ariaSort,
  columnName,
  nextTableSort,
  type TableColumn,
  type TableSort,
  tableFit,
} from './table-sort.ts';

/**
 * The board as a table: a row an issue, sorted by any column from its
 * header. A row peeks at its issue when clicked, as a card does, and J and
 * K step from row to row (each is a `data-card`). Fitted to its own box,
 * not the screen: narrow (a phone, or beside the chat), where eight columns
 * would scroll sideways, it is a list instead: key, title, status and who
 * has it, sorted from a choice above.
 */

/** Each column's width, in full and with faces only for assignees; the title takes the rest. */
const WIDTHS: Record<'full' | 'compact', Record<Exclude<TableColumn, 'title'>, string>> = {
  full: {
    key: 'w-20',
    status: 'w-32',
    priority: 'w-24',
    assignee: 'w-40',
    due: 'w-36',
    estimate: 'w-24',
    cycle: 'w-32',
  },
  compact: {
    key: 'w-[4.5rem]',
    status: 'w-28',
    priority: 'w-20',
    assignee: 'w-[4.5rem]',
    due: 'w-36',
    estimate: 'w-[4.5rem]',
    cycle: 'w-24',
  },
};

type ColumnChoice = { hidden: readonly TableColumn[]; onColumn: (column: TableColumn) => void };

export function BoardTable({
  sort,
  onSort,
  cycleNames,
  group,
  onGroup,
  nested,
  onNested,
  hidden,
  onColumn,
  ...shared
}: Shared &
  GroupChoice &
  NestChoice &
  ColumnChoice & {
    sort: TableSort;
    onSort: (next: TableSort) => void;
    cycleNames: ReadonlyMap<string, string>;
  }) {
  const [box, size] = useBoxSize<HTMLDivElement>();
  const fit = tableFit(size?.width ?? null);
  const { snug, setSnug } = useSnugRows();
  const { t } = useT();
  return (
    <div ref={box} className="mt-6">
      {(shared.groups?.length ?? shared.rows.length) === 0 ? (
        <p className="text-sm text-faint">{t('table.noIssues')}</p>
      ) : fit === 'list' ? (
        <PhoneList
          sort={sort}
          onSort={onSort}
          group={group}
          onGroup={onGroup}
          nested={nested}
          onNested={onNested}
          {...shared}
        />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <ColumnsPick hidden={hidden} onColumn={onColumn} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <NestPick nested={nested} onNested={onNested} />
              <SnugPick snug={snug} onSnug={setSnug} />
              <FoldAll nest={shared.nest} />
              <GroupPick group={group} onGroup={onGroup} />
            </div>
          </div>
          <WideTable
            fit={fit}
            snug={snug}
            sort={sort}
            onSort={onSort}
            cycleNames={cycleNames}
            // The column it is sorted by shows, even hidden here, so the order can be read.
            columns={shownColumns(hidden.filter((column) => column !== sort?.column))}
            {...shared}
          />
        </>
      )}
    </div>
  );
}

/** Which columns the wide table shows: the key and title always, the rest ticked. */
function ColumnsPick({ hidden, onColumn }: ColumnChoice) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { t, plural, locale } = useT();
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((now) => !now)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs text-muted transition-colors duration-[var(--micro)] hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <ColumnsIcon size={14} aria-hidden="true" />
        {t('table.columns')}
        {hidden.length > 0 ? (
          <span className="tabular-nums text-faint">{plural('table.hidden', hidden.length)}</span>
        ) : null}
      </button>
      {open ? (
        <fieldset id={id} className="mt-2 flex flex-wrap gap-x-4 gap-y-2 px-0.5 text-xs">
          <legend className="sr-only">{t('table.columnsShown')}</legend>
          {HIDEABLE_COLUMNS.map((column) => (
            <label key={column} className="inline-flex items-center gap-1.5 text-muted">
              <input
                type="checkbox"
                checked={!hidden.includes(column)}
                onChange={() => onColumn(column)}
                className="accent-accent"
              />
              {columnName(column, locale)}
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}

/** A click anywhere on a row but its own controls peeks at it. */
function onRowClick(event: MouseEvent<HTMLElement>, issue: LocalIssue, open: (id: string) => void) {
  if (issue.pending) return;
  if ((event.target as HTMLElement).closest('a, button, input, label')) return;
  open(issue.id);
}

const ROW =
  'cursor-pointer outline-none transition-colors duration-[var(--micro)] hover:bg-raised focus-visible:bg-raised focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft aria-[current=true]:bg-accent/10';

function WideTable({
  workspaceId,
  rows,
  avatars,
  peeked,
  onRowKey,
  onTitleClick,
  onOpen,
  selecting,
  isSelected,
  onSelect,
  fit,
  snug,
  sort,
  onSort,
  cycleNames,
  groups,
  folded,
  onFold,
  columns,
  fields,
  names,
  nest,
  progress,
}: Shared & {
  fit: 'full' | 'compact';
  /** Less room above and below each row, as chosen beside Nested. */
  snug: boolean;
  sort: TableSort;
  onSort: (next: TableSort) => void;
  cycleNames: ReadonlyMap<string, string>;
  columns: readonly TableColumn[];
}) {
  const widths = WIDTHS[fit];
  const { t } = useT();
  const rowProps = {
    workspaceId,
    avatars,
    peeked,
    onRowKey,
    onTitleClick,
    onOpen,
    selecting,
    isSelected,
    onSelect,
    fit,
    cycleNames,
    columns,
    fields,
    names,
    nest,
    progress,
  };
  return (
    <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-line/70 bg-raised/60 shadow-card">
      <table
        className={`w-full table-fixed border-collapse text-left text-sm ${snug ? SNUG_CELLS : ''}`}
      >
        <caption className="sr-only">{t('table.caption')}</caption>
        <colgroup>
          {selecting ? <col className="w-10" /> : null}
          {columns.map((column) => (
            <col key={column} className={column === 'title' ? '' : widths[column]} />
          ))}
          {fields.map((field) => (
            <col key={field.id} className="w-36" />
          ))}
        </colgroup>
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            {selecting ? (
              <th scope="col">
                <span className="sr-only">{t('table.selected')}</span>
              </th>
            ) : null}
            {columns.map((column) => (
              <SortHeader key={column} column={column} sort={sort} onSort={onSort} />
            ))}
            {fields.map((field) => (
              <th key={field.id} scope="col" className="truncate px-3 py-1.5 font-normal">
                {field.name}
              </th>
            ))}
          </tr>
        </thead>
        {groups ? (
          groups.map((group) => {
            const open = !folded.includes(group.key);
            return (
              <tbody key={group.key} className="divide-y divide-line/60 border-t border-line">
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={columns.length + fields.length + (selecting ? 1 : 0)}
                    className="bg-surface/60 px-3 py-1.5 text-left text-xs font-normal"
                  >
                    <GroupHeading group={group} open={open} onFold={onFold} />
                  </th>
                </tr>
                {open
                  ? group.rows
                      .filter((issue) => !nest.away.has(issue.id))
                      .map((issue) => <WideRow key={issue.id} issue={issue} {...rowProps} />)
                  : null}
              </tbody>
            );
          })
        ) : (
          <tbody className="divide-y divide-line/60">
            {rows.map((issue) => (
              <WideRow key={issue.id} issue={issue} {...rowProps} />
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}

type RowProps = Omit<Shared, 'rows' | 'groups' | 'folded' | 'onFold'> & {
  fit: 'full' | 'compact';
  cycleNames: ReadonlyMap<string, string>;
  /** The columns shown, in order. */
  columns: readonly TableColumn[];
};

/** One issue as a row of the table, a cell each column shown. */
function WideRow({
  issue,
  peeked,
  onRowKey,
  onOpen,
  selecting,
  isSelected,
  onSelect,
  columns,
  fields,
  names,
  ...cell
}: RowProps & { issue: LocalIssue }) {
  return (
    <tr
      key={issue.id}
      data-card={issue.id}
      data-status={issue.status}
      tabIndex={-1}
      aria-label={`${issue.key} ${issue.title}`}
      aria-current={peeked === issue.id || undefined}
      onKeyDown={(event) => {
        if (!onNestKey(event, issue.id, cell.nest)) onRowKey(event, issue);
      }}
      onClick={(event) => onRowClick(event, issue, onOpen)}
      className={ROW}
    >
      {selecting ? (
        <td className="px-3 py-2">
          <PickBox issue={issue} picked={isSelected(issue.id)} onPick={onSelect} />
        </td>
      ) : null}
      {columns.map((column) => (
        <Cell key={column} column={column} issue={issue} peeked={peeked} {...cell} />
      ))}
      {fields.map((field) => (
        <FieldCell key={field.id} field={field} issue={issue} names={names} />
      ))}
    </tr>
  );
}

/** One issue's cell in one column. */
function Cell({
  column,
  issue,
  workspaceId,
  avatars,
  peeked,
  onTitleClick,
  fit,
  cycleNames,
  nest,
  progress,
}: Pick<
  RowProps,
  'workspaceId' | 'avatars' | 'peeked' | 'onTitleClick' | 'fit' | 'cycleNames' | 'nest' | 'progress'
> & {
  column: TableColumn;
  issue: LocalIssue;
}) {
  switch (column) {
    case 'key':
      return (
        <td className="whitespace-nowrap px-3 py-2 font-mono text-[0.6875rem] text-faint">
          <span className="inline-flex items-center gap-1.5">
            <TypeMark workspaceId={workspaceId} typeId={issue.typeId} />
            {issue.key}
          </span>
        </td>
      );
    case 'title':
      return (
        <td className="px-3 py-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <NestMark place={nest.places.get(issue.id)} />
            <ParentFold id={issue.id} issueKey={issue.key} nest={nest} />
            <span className="min-w-0 flex-1">
              <Title
                workspaceId={workspaceId}
                issue={issue}
                peeked={peeked}
                onClick={onTitleClick}
              />
            </span>
            <SubIssueProgressMark progress={progress.get(issue.id)} />
            <FoldedCount id={issue.id} nest={nest} />
          </span>
        </td>
      );
    case 'status':
      return (
        <td className="px-3 py-2">
          <span className="flex">
            <BoardStatusBadge workspaceId={workspaceId} issue={issue} />
          </span>
        </td>
      );
    case 'priority':
      return (
        <td className="px-3 py-2">
          <span className="flex">
            <PriorityBadge priority={issue.priority} />
          </span>
        </td>
      );
    case 'assignee':
      return (
        <td className="px-3 py-2">
          <Assignee issue={issue} avatars={avatars} named={fit === 'full'} />
        </td>
      );
    case 'due':
      return <DueCell issue={issue} />;
    case 'estimate':
      return <EstimateCell issue={issue} />;
    case 'cycle':
      return (
        <td className="truncate px-3 py-2 text-xs text-muted">
          {issue.cycleId ? cycleNames.get(issue.cycleId) : null}
        </td>
      );
  }
}

/** One issue's value for one of the board's own fields, in words. */
function FieldCell({
  field,
  issue,
  names,
}: {
  field: BoardFieldLike;
  issue: LocalIssue;
  names: ReadonlyMap<string, string>;
}) {
  const { locale } = useT();
  const text = fieldValueText(field, issue.fields?.[field.id], names, locale);
  return (
    <td title={text ?? undefined} className="truncate px-3 py-2 text-xs text-muted">
      {text}
    </td>
  );
}

function DueCell({ issue }: { issue: LocalIssue }) {
  const finished = isClosed(issue.status);
  return (
    <td className="whitespace-nowrap px-3 py-2">
      <span className="flex">
        {issue.dueOn ? <DueChip dueOn={issue.dueOn} finished={finished} /> : null}
      </span>
    </td>
  );
}

function EstimateCell({ issue }: { issue: LocalIssue }) {
  const { locale } = useT();
  const scale = useEstimateScale();
  const time = cardEstimate(scale, issue, locale);
  return (
    <td
      title={time?.title}
      className={`whitespace-nowrap px-3 py-2 text-xs tabular-nums ${
        time?.over ? 'text-amber-300' : 'text-muted'
      }`}
    >
      {time?.text}
    </td>
  );
}

/** A column's name, which sorts by it: once, again the other way, a third time back to the board's order. */
function SortHeader({
  column,
  sort,
  onSort,
}: {
  column: TableColumn;
  sort: TableSort;
  onSort: (next: TableSort) => void;
}) {
  const said = ariaSort(sort, column);
  const { locale } = useT();
  const Icon =
    said === 'ascending' ? CaretUpIcon : said === 'descending' ? CaretDownIcon : CaretUpDownIcon;
  return (
    <th scope="col" aria-sort={said} className="px-1.5 py-1.5 font-normal">
      <button
        type="button"
        onClick={() => onSort(nextTableSort(sort, column))}
        className={`group inline-flex h-7 items-center gap-1 rounded px-1.5 transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
          said === 'none' ? '' : 'font-medium text-content'
        }`}
      >
        {columnName(column, locale)}
        <Icon
          size={12}
          aria-hidden="true"
          className={
            said === 'none'
              ? 'opacity-0 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-60'
              : ''
          }
        />
      </button>
    </th>
  );
}

function Title({
  workspaceId,
  issue,
  peeked,
  onClick,
}: {
  workspaceId: string;
  issue: LocalIssue;
  peeked: string | null;
  onClick: (event: MouseEvent, id: string) => void;
}) {
  const { t } = useT();
  // Made offline, it has no page yet to open.
  if (issue.pending) {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-content">{issue.title}</span>
        <span className="shrink-0 text-[0.6875rem] font-medium text-amber-500/90">
          {t('board.unsynced')}
        </span>
      </span>
    );
  }
  return (
    <Link
      href={`/workspaces/${workspaceId}/issues/${issue.id}`}
      onClick={(event) => onClick(event, issue.id)}
      aria-current={peeked === issue.id || undefined}
      // What flies to the heading as the row opens (issue-morph.ts).
      data-morph-title
      className="block truncate text-content hover:underline focus-visible:outline-none focus-visible:underline"
    >
      {issue.title}
    </Link>
  );
}
