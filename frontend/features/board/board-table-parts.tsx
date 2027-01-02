'use client';

import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react';
import { type Avatar as AvatarRef, type BoardFieldLike, TABLE_GROUPS } from '@robis/shared';
import type { LocalIssue } from '@robis/sync';
import type { KeyboardEvent, MouseEvent } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { groupEstimate } from './folded-groups.ts';
import type { Progress } from './sub-issue-progress.ts';
import { groupName, type RowGroup, type TableGroup } from './table-group.ts';
import type { NestView } from './table-nest.ts';

/**
 * What the board's wide table and its phone list share: the rows and what
 * to do with them, the Group by choice, a group's heading, the assignee's
 * face and the box that selects a row.
 */

export type Shared = {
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
  /** Each parent's sub-issues on this board, done of all. */
  progress: ReadonlyMap<string, Progress>;
};

export type GroupChoice = { group: TableGroup | null; onGroup: (next: TableGroup | null) => void };

/** How the table is split into groups, or not at all. */
export function GroupPick({ group, onGroup, tall = false }: GroupChoice & { tall?: boolean }) {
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

/**
 * A group's heading, which folds it: its name, how many rows it has and,
 * when they carry estimates, their total.
 */
export function GroupHeading({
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

export function Assignee({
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

export function PickBox({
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
