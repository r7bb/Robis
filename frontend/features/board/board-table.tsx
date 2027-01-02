'use client';

import {
  ArrowsDownUpIcon,
  CaretDownIcon,
  CaretRightIcon,
  CaretUpDownIcon,
  CaretUpIcon,
  ColumnsIcon,
} from '@phosphor-icons/react';
import {
  type Avatar as AvatarRef,
  type BoardFieldLike,
  isClosed,
  TABLE_COLUMNS,
  TABLE_GROUPS,
} from '@robis/shared';
import type { LocalIssue } from '@robis/sync';
import Link from 'next/link';
import { type KeyboardEvent, type MouseEvent, type ReactNode, useId, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { PriorityBadge } from '../../components/ui/badges.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import { cardEstimate } from '../../lib/estimate.ts';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useBoxSize } from '../../lib/use-box-size.ts';
import { TypeMark } from '../issue-types/type-icon.tsx';
import { fieldValueText } from '../issues/field-words.ts';
import { BoardStatusBadge } from './board-status-badge.tsx';
import { groupEstimate } from './folded-groups.ts';
import { HIDEABLE_COLUMNS, shownColumns } from './table-columns.ts';
import { groupName, type RowGroup, type TableGroup } from './table-group.ts';
import type { NestView } from './table-nest.ts';
import {
  FoldAll,
  FoldedCount,
  type NestChoice,
  NestMark,
  NestPick,
  onNestKey,
  ParentFold,
} from './table-nest-ui.tsx';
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

type Shared = {
  workspaceId: string;
  rows: readonly LocalIssue[];
  avatars: ReadonlyMap<string, AvatarRef>;
  peeked: string | null;
  /** Enter on a focused row peeks at it. */
  onRowKey: (event: KeyboardEvent<HTMLElement>, issue: LocalIssue) => void;
  /** A plain click on a title peeks; with a modifier, its page opens. */
  onTitleClick: (event: MouseEvent, id: string) => void;
  onOpen: (id: string) => void;
  selecting: boolean;
  isSelected: (id: string) => boolean;
  onSelect: (id: string) => void;
  /** The rows in groups, each in the table's order; null when not grouped. */
  groups: readonly RowGroup<LocalIssue>[] | null;
  /** The groups folded to their heading, by key. */
  folded: readonly string[];
  onFold: (key: string) => void;
  /** The board's own fields, a column each after the usual ones. */
  fields: readonly BoardFieldLike[];
  /** Members' names, for a person field's cells. */
  names: ReadonlyMap<string, string>;
  /** Where each sub-issue sits under its parent, and what is folded, when the table nests them. */
  nest: NestView;
};

type GroupChoice = { group: TableGroup | null; onGroup: (next: TableGroup | null) => void };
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
              <FoldAll nest={shared.nest} />
              <GroupPick group={group} onGroup={onGroup} />
            </div>
          </div>
          <WideTable
            fit={fit}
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

/** How the table is split into groups, or not at all. */
function GroupPick({ group, onGroup, tall = false }: GroupChoice & { tall?: boolean }) {
  const { t, locale } = useT();
  const size = tall
    ? 'h-11 min-w-0 flex-1 rounded-full px-3.5 text-sm'
    : 'h-8 rounded-md px-2 text-xs';
  return (
    <label className={`flex items-center gap-2 text-muted ${tall ? 'text-sm' : 'text-xs'}`}>
      <span className={tall ? 'w-16 shrink-0' : undefined}>{t('table.groupBy')}</span>
      <select
        value={group ?? ''}
        onChange={(event) => onGroup((event.target.value || null) as TableGroup | null)}
        className={`${size} border border-line bg-surface text-content focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft`}
      >
        <option value="">{t('table.nothing')}</option>
        {TABLE_GROUPS.map((choice) => (
          <option key={choice} value={choice}>
            {groupName(choice, locale)}
          </option>
        ))}
      </select>
    </label>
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

/**
 * A group's heading, which folds it: its name, how many rows it has and,
 * when they carry estimates, their total.
 */
function GroupHeading({
  group,
  open,
  onFold,
}: {
  group: RowGroup<LocalIssue>;
  open: boolean;
  onFold: (key: string) => void;
}) {
  const { locale } = useT();
  const scale = useEstimateScale();
  const hours = groupEstimate(group.rows, locale, scale);
  const Caret = open ? CaretDownIcon : CaretRightIcon;
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => onFold(group.key)}
      className="-mx-1 flex items-center gap-1.5 rounded px-1 py-0.5 text-left transition-colors duration-[var(--micro)] hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <Caret size={12} weight="bold" aria-hidden="true" className="text-faint" />
      <span className="font-medium text-content">{group.label}</span>
      <span className="tabular-nums text-faint">{group.rows.length}</span>
      {hours ? (
        <span className="tabular-nums text-faint" title={hours.title}>
          <span aria-hidden="true">· {hours.text}</span>
          <span className="sr-only">, {hours.title}</span>
        </span>
      ) : null}
    </button>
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
}: Shared & {
  fit: 'full' | 'compact';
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
  };
  return (
    <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-line/70 bg-raised/60 shadow-card">
      <table className="w-full table-fixed border-collapse text-left text-sm">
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
}: Pick<
  RowProps,
  'workspaceId' | 'avatars' | 'peeked' | 'onTitleClick' | 'fit' | 'cycleNames' | 'nest'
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

function Assignee({
  issue,
  avatars,
  named = false,
}: {
  issue: LocalIssue;
  avatars: ReadonlyMap<string, AvatarRef>;
  named?: boolean;
}) {
  const name = issue.assigneeName;
  const { t } = useT();
  if (!name) return <span className="h-6 w-6 shrink-0" aria-hidden="true" />;
  return (
    <span title={name} className="flex min-w-0 items-center gap-2">
      <Avatar
        name={name}
        seed={issue.assigneeId ?? undefined}
        avatar={issue.assigneeId ? (avatars.get(issue.assigneeId) ?? null) : null}
        size="sm"
      />
      {named ? (
        <span className="truncate text-xs text-muted">{name}</span>
      ) : (
        <span className="sr-only">{t('board.assignedTo', { name })}</span>
      )}
    </span>
  );
}

function PickBox({
  issue,
  picked,
  onPick,
}: {
  issue: LocalIssue;
  picked: boolean;
  onPick: (id: string) => void;
}) {
  const { t } = useT();
  if (issue.pending) return null;
  return (
    <input
      type="checkbox"
      checked={picked}
      onChange={() => onPick(issue.id)}
      aria-label={t('board.selectCard', { key: issue.key })}
      className="accent-accent"
    />
  );
}

/** The table on a phone: a row an issue, its key, title, status and who has it. */
function PhoneList({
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
        folded={<FoldedCount id={issue.id} nest={nest} />}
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
  folded,
}: {
  workspaceId: string;
  issue: LocalIssue;
  avatars: ReadonlyMap<string, AvatarRef>;
  peeked: string | null;
  onClick: (event: MouseEvent, id: string) => void;
  /** How many sub-issues are folded under it, if any. */
  folded: ReactNode;
}) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 font-mono text-[0.625rem] text-faint">
          <TypeMark workspaceId={workspaceId} typeId={issue.typeId} size={11} />
          {issue.key}
          {folded}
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
