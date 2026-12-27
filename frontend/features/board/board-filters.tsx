'use client';

import {
  BOARD_COLUMNS,
  type BoardFilter,
  type BoardLayout,
  boardTakesType,
  contracts,
  ISSUE_PRIORITIES,
  type IssuePriority,
  type IssueStatus,
  NO_ASSIGNEE,
  NO_CYCLE,
  NO_LABEL,
  NO_MILESTONE,
  NO_RELEASE,
  NO_TYPE,
  typesInOrder,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { priorityLabel, statusLabel } from '../../components/ui/badges.tsx';
import { call } from '../../lib/api.ts';
import { isFiltered, toggleMine, withField } from '../../lib/board-filter.ts';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useCustomers } from '../customers/use-customers.ts';
import { useCycles } from '../cycles/use-cycles.ts';
import { useBoardTypeIds, useIssueTypes } from '../issue-types/use-issue-types.ts';
import { useMilestones } from '../milestones/use-milestones.ts';
import { useReleases } from '../releases/use-releases.ts';
import { FIELD_CLASS, TOOL_BUTTON } from './board-classes.ts';
import { type FilterChoice, filterChips } from './filter-chips.ts';
import { SavedViews } from './saved-views.tsx';

/**
 * The board's filter bar (C1): narrow by status, priority, assignee,
 * label, customer and more, pick a saved view, and (for members) keep the current filter as a
 * view of its own. The filter itself lives in the URL; this only edits it.
 */

/** The bar's own buttons: Mine and Filter, one height with the chips beside them. */
const PILL =
  'inline-flex h-11 items-center gap-1.5 rounded-full border border-line bg-raised px-3.5 text-sm text-muted shadow-card transition-colors hover:border-muted/40 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-8 sm:px-3 sm:text-xs';

type Option = { value: string; label: string };

/** Mine: one tap to the issues given to you, and again to everyone's. */
function MineButton({
  filter,
  onChange,
}: {
  filter: BoardFilter;
  onChange: (next: BoardFilter) => void;
}) {
  const me = useMyId();
  const { t } = useT();
  if (!me) return null;
  const on = filter.assigneeId === me;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(toggleMine(filter, me))}
      title={t('board.mineTitle')}
      className={`${PILL} ${on ? 'border-accent/60 text-content' : ''}`}
    >
      {t('board.mine')}
    </button>
  );
}

export function BoardFilters({
  workspaceId,
  projectId,
  filter,
  onChange,
  layout,
  onPickView,
  canEdit,
  labels,
  children,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  onChange: (next: BoardFilter) => void;
  /** How the board is laid out now, which a view saved here keeps. */
  layout: BoardLayout;
  /** Open a saved view: its filter, in its layout. */
  onPickView: (filter: BoardFilter, layout: BoardLayout) => void;
  canEdit: boolean;
  labels: readonly { id: string; name: string }[];
  /** After Filter: the board's order. */
  children?: ReactNode;
}) {
  const me = useMyId();
  const { t, locale } = useT();
  const fields = useFilterFields(workspaceId, projectId, labels);
  const chips = filterChips(filter, fields, me, locale);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useCloseOutside(wrap, open, () => setOpen(false));
  const count = Object.values(filter).filter(Boolean).length;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the panel from any field in it
    <div
      ref={wrap}
      // Its panel hangs from the board's row of controls, which is positioned (ProjectBoard).
      className="flex min-w-0 flex-wrap items-center gap-2"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      {/* The view, Mine, Filter and the order keep their places; the
          filters in use follow them as words. */}
      <SavedViews
        workspaceId={workspaceId}
        projectId={projectId}
        filter={filter}
        layout={layout}
        onChange={onChange}
        onPickView={onPickView}
        canEdit={canEdit}
      />
      <MineButton filter={filter} onChange={onChange} />
      <button
        ref={button}
        type="button"
        data-filters-toggle
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
        className={`${PILL} ${count > 0 || open ? 'border-accent/60 text-content' : ''}`}
      >
        {t('board.filterButton')}
        {count > 0 ? (
          <span className="rounded-full bg-accent/20 px-1.5 tabular-nums text-content">
            {count}
          </span>
        ) : null}
      </button>
      {children}
      {chips.map((chip) => (
        <button
          key={chip.field}
          type="button"
          onClick={() => onChange(withField(filter, chip.field, ''))}
          aria-label={t('board.removeFilter', { name: chip.name, value: chip.value })}
          title={t('board.removeFilterTitle')}
          className="filter-chip inline-flex h-11 max-w-56 items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3.5 text-sm text-muted transition-colors hover:border-accent hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-8 sm:px-3 sm:text-xs"
        >
          <span className="shrink-0">{chip.name}</span>
          <span className="truncate text-content">{chip.value}</span>
          <span aria-hidden="true" className="shrink-0 text-faint">
            ×
          </span>
        </button>
      ))}
      {isFiltered(filter) && (
        <button type="button" onClick={() => onChange({})} className={TOOL_BUTTON}>
          {t('board.clearFilters')}
        </button>
      )}
      <fieldset
        id={panelId}
        hidden={!open}
        className="absolute left-0 top-full z-30 mt-2 w-[min(40rem,calc(100vw-2rem))] rounded-xl border border-line bg-raised p-4 shadow-pop"
      >
        <legend className="sr-only">{t('board.filterLegend')}</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {fields.map((field) => (
            // The select carries the field's name as its own label (FilterSelect).
            <div
              key={field.field}
              data-customer-filter={field.field === 'customerId' ? '' : undefined}
              className="flex min-w-0 flex-col gap-1 text-xs text-faint"
            >
              <span aria-hidden="true">{field.name}</span>
              <FilterSelect
                label={field.name}
                shortcut={field.field === 'status' ? 'filter' : undefined}
                any={field.any}
                value={filter[field.field]}
                options={field.options}
                onChange={(v) => onChange(withField(filter, field.field, v))}
              />
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-faint">{t('board.filterNote')}</p>
      </fieldset>
    </div>
  );
}

/** Closes on a press outside, or when focus moves on out of it (Tab past the last field). */
function useCloseOutside(wrap: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const outside = (target: EventTarget | null) =>
      target instanceof Node && !wrap.current?.contains(target);
    const onPointer = (event: PointerEvent) => outside(event.target) && close();
    const onFocus = (event: FocusEvent) => outside(event.target) && close();
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('focusin', onFocus);
    };
  }, [wrap, open, close]);
}

/**
 * Every field the board can be filtered by, with its choices; cycles,
 * milestones, customers and releases once loaded, and only where there are any.
 */
function useFilterFields(
  workspaceId: string,
  projectId: string,
  labels: readonly { id: string; name: string }[],
): FilterChoice[] {
  const { t, locale } = useT();
  // Over the estimate means more time logged than estimated: only a time board has it.
  const timed = useEstimateScale() === 'time';
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const cycles = useCycles(workspaceId, projectId);
  const releases = useReleases(workspaceId);
  const cycleOptions = (cycles.data?.cycles ?? []).map((c) => ({ value: c.id, label: c.name }));
  const milestones = useMilestones(workspaceId, projectId);
  const milestoneOptions = (milestones.data?.milestones ?? []).map((m) => ({
    value: m.id,
    label: m.name,
  }));
  // The types this board uses, archived ones too: old issues keep them.
  const types = useIssueTypes(workspaceId).types;
  const boardTypes = useBoardTypeIds(workspaceId, projectId);
  const typeOptions = typesInOrder(
    types.filter((type) => boardTakesType(boardTypes, type.id) || type.archived),
  ).map((type) => ({ value: type.id, label: type.name }));
  const customers = useCustomers(workspaceId);
  const customerOptions = (customers.data?.customers ?? []).map((c) => ({
    value: c.id,
    label: c.name,
  }));
  const releaseOptions = (releases.data?.releases ?? []).map((r) => ({
    value: r.id,
    label: r.name,
  }));
  // Work waiting for an approver, on a board that asks for approval.
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const asksApproval =
    projects.data?.projects.find((project) => project.id === projectId)?.requireApproval ?? false;
  return [
    {
      field: 'status',
      name: t('board.filter.status'),
      any: t('board.filter.anyStatus'),
      options: BOARD_COLUMNS.map((s: IssueStatus) => ({ value: s, label: statusLabel(s, locale) })),
    },
    {
      field: 'priority',
      name: t('board.filter.priority'),
      any: t('board.filter.anyPriority'),
      options: ISSUE_PRIORITIES.map((p: IssuePriority) => ({
        value: p,
        label: priorityLabel(p, locale),
      })),
    },
    {
      field: 'assigneeId',
      name: t('board.filter.assignee'),
      any: t('board.filter.anyone'),
      options: [
        // Work nobody has taken yet, for triage and planning.
        { value: NO_ASSIGNEE, label: t('board.filter.noOne') },
        ...(members.data?.members ?? []).map((m) => ({ value: m.userId, label: m.name })),
      ],
    },
    {
      field: 'labelId',
      name: t('board.filter.label'),
      any: t('board.filter.anyLabel'),
      // Work nobody has sorted yet, for triage.
      options: [
        { value: NO_LABEL, label: t('board.filter.noLabels') },
        ...labels.map((l) => ({ value: l.id, label: l.name })),
      ],
    },
    {
      field: 'due',
      name: t('board.filter.due'),
      any: t('board.filter.anyDue'),
      options: worded(DUE_OPTIONS, t),
    },
    {
      field: 'estimate',
      name: t('board.filter.estimate'),
      any: t('board.filter.anyEstimate'),
      options: worded(
        ESTIMATE_OPTIONS.filter((option) => timed || option.value !== 'over'),
        t,
      ),
    },
    {
      field: 'stuck',
      name: t('board.filter.stuck'),
      any: t('board.filter.anyWork'),
      options: worded(STUCK_OPTIONS, t),
    },
    {
      field: 'blocked',
      name: t('board.filter.blocked'),
      any: t('board.filter.anyWork'),
      options: worded(BLOCKED_OPTIONS, t),
    },
    ...(asksApproval
      ? ([
          {
            field: 'awaiting',
            name: t('board.filter.awaiting'),
            any: t('board.filter.anyWork'),
            options: worded(AWAITING_OPTIONS, t),
          },
        ] as FilterChoice[])
      : []),
    ...(cycleOptions.length > 0
      ? ([
          {
            field: 'cycleId',
            name: t('board.filter.cycle'),
            any: t('board.filter.anyCycle'),
            // Not planned yet, for grooming the backlog into the next cycle.
            options: [{ value: NO_CYCLE, label: t('board.filter.noCycle') }, ...cycleOptions],
          },
          {
            field: 'carried',
            name: t('board.filter.carried'),
            any: t('board.filter.anyWork'),
            options: worded(CARRIED_OPTIONS, t),
          },
        ] as FilterChoice[])
      : []),
    ...(milestoneOptions.length > 0
      ? ([
          {
            field: 'milestoneId',
            name: t('board.filter.milestone'),
            any: t('board.filter.anyMilestone'),
            options: [
              { value: NO_MILESTONE, label: t('board.filter.noMilestone') },
              ...milestoneOptions,
            ],
          },
        ] as FilterChoice[])
      : []),
    ...(typeOptions.length > 0
      ? ([
          {
            field: 'type',
            name: t('board.filter.type'),
            any: t('board.filter.anyType'),
            options: [{ value: NO_TYPE, label: t('board.filter.noType') }, ...typeOptions],
          },
        ] as FilterChoice[])
      : []),
    ...(customerOptions.length > 0
      ? ([
          {
            field: 'customerId',
            name: t('board.filter.customer'),
            any: t('board.filter.anyCustomer'),
            options: customerOptions,
          },
        ] as FilterChoice[])
      : []),
    ...(releaseOptions.length > 0
      ? ([
          {
            field: 'releaseId',
            name: t('board.filter.release'),
            any: t('board.filter.anyRelease'),
            options: [{ value: NO_RELEASE, label: t('board.filter.noRelease') }, ...releaseOptions],
          },
        ] as FilterChoice[])
      : []),
  ];
}

/** A fixed choice, its words kept under a key until shown. */
type KeyedOption = { value: string; label: MessageKey };

/** Fixed choices in the reader's language. */
const worded = (options: readonly KeyedOption[], t: (key: MessageKey) => string): Option[] =>
  options.map((option) => ({ value: option.value, label: t(option.label) }));

/** By due day, on your own calendar; overdue counts only work still open. */
const DUE_OPTIONS: readonly KeyedOption[] = [
  { value: 'overdue', label: 'board.filter.overdue' },
  { value: 'today', label: 'board.filter.dueToday' },
  { value: 'week', label: 'board.filter.dueWeek' },
  { value: 'none', label: 'board.filter.noDue' },
];

/** By estimate; over it means more time logged than it was estimated to take (time boards only). */
const ESTIMATE_OPTIONS: readonly KeyedOption[] = [
  { value: 'set', label: 'board.filter.estimated' },
  { value: 'none', label: 'board.filter.noEstimate' },
  { value: 'over', label: 'board.filter.overEstimate' },
];

/** Work a week or more in progress or in review: what has stalled. */
const STUCK_OPTIONS: readonly KeyedOption[] = [{ value: 'yes', label: 'board.filter.stuckWeek' }];

/** Moved to Done on a board that asks for approval, waiting for an approver. */
const AWAITING_OPTIONS: readonly KeyedOption[] = [
  { value: 'yes', label: 'board.filter.awaitingApproval' },
];

/** By what it waits on: held up by unfinished work, or by nothing. */
const BLOCKED_OPTIONS: readonly KeyedOption[] = [
  { value: 'yes', label: 'board.filter.waiting' },
  { value: 'no', label: 'board.filter.notWaiting' },
];

/** Work moved on from an earlier cycle unfinished: what keeps slipping. */
const CARRIED_OPTIONS: readonly KeyedOption[] = [
  { value: 'yes', label: 'board.filter.carriedOver' },
];

function FilterSelect({
  label,
  shortcut,
  any,
  value,
  options,
  onChange,
}: {
  label: string;
  /** The board key (C2) that jumps here. */
  shortcut?: string;
  any: string;
  value: string | undefined;
  options: readonly Option[];
  onChange: (value: string) => void;
}) {
  return (
    <select
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      data-shortcut={shortcut}
      className={[FIELD_CLASS, value ? 'border-accent/60 text-content' : ''].join(' ')}
    >
      <option value="">{any}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
