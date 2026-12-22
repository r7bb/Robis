'use client';

import {
  BOARD_COLUMNS,
  type BoardFilter,
  type BoardLayout,
  contracts,
  ISSUE_PRIORITIES,
  type IssuePriority,
  type IssueStatus,
  isLaidOut,
  NO_ASSIGNEE,
  NO_CYCLE,
  NO_LABEL,
  NO_RELEASE,
  plainLayout,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type FormEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { priorityLabel, statusLabel } from '../../components/ui/badges.tsx';
import { call } from '../../lib/api.ts';
import { isFiltered, sameFilter, toggleMine, withField } from '../../lib/board-filter.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useCycles } from '../cycles/use-cycles.ts';
import { useReleases } from '../releases/use-releases.ts';
import { SOLID_DISABLED, TOOL_BUTTON } from './board-classes.ts';
import { type FilterChoice, filterChips } from './filter-chips.ts';

/**
 * The board's filter bar (C1): narrow by status, priority, assignee and
 * label, pick a saved view, and (for members) keep the current filter as a
 * view of its own. The filter itself lives in the URL; this only edits it.
 */

/**
 * Every control in the bar is one height: a thumb's on a phone, where a
 * drop-down's words are 16px (globals.css) and the pills' are near it;
 * wider, the tight 32px with small words.
 */
const FIELD_CLASS =
  'h-11 w-full min-w-0 truncate rounded-md border border-line bg-surface px-2 py-1 text-sm text-muted outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-8 sm:text-xs';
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
  if (!me) return null;
  const on = filter.assigneeId === me;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(toggleMine(filter, me))}
      title="Only issues given to you"
      className={`${PILL} ${on ? 'border-accent/60 text-content' : ''}`}
    >
      Mine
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
  /** At the end of the bar: the board's order. */
  children?: ReactNode;
}) {
  const me = useMyId();
  const fields = useFilterFields(workspaceId, projectId, labels);
  const chips = filterChips(filter, fields, me);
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
      className="relative mt-6"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      {/* One line: the view, Mine, the Filter button and the filters in use
          read as words, then the order at the end. */}
      <div className="flex flex-wrap items-center gap-2">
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
          Filter
          {count > 0 ? (
            <span className="rounded-full bg-accent/20 px-1.5 tabular-nums text-content">
              {count}
            </span>
          ) : null}
        </button>
        {chips.map((chip) => (
          <button
            key={chip.field}
            type="button"
            onClick={() => onChange(withField(filter, chip.field, ''))}
            aria-label={`Remove filter ${chip.name}: ${chip.value}`}
            title="Remove this filter"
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
            Clear filters
          </button>
        )}
        {children ? (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
            {children}
          </div>
        ) : null}
      </div>

      <fieldset
        id={panelId}
        hidden={!open}
        className="absolute left-0 top-full z-30 mt-2 w-[min(40rem,calc(100vw-2rem))] rounded-xl border border-line bg-raised p-4 shadow-pop"
      >
        <legend className="sr-only">Filter the board</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {fields.map((field) => (
            // The select carries the field's name as its own label (FilterSelect).
            <div key={field.field} className="flex min-w-0 flex-col gap-1 text-xs text-faint">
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
        <p className="mt-3 text-xs text-faint">
          Filters live in the address, so a link or a saved view keeps them.
        </p>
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

/** Every field the board can be filtered by, with its choices; cycles and releases once loaded. */
function useFilterFields(
  workspaceId: string,
  projectId: string,
  labels: readonly { id: string; name: string }[],
): FilterChoice[] {
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const cycles = useCycles(workspaceId, projectId);
  const releases = useReleases(workspaceId);
  const cycleOptions = (cycles.data?.cycles ?? []).map((c) => ({ value: c.id, label: c.name }));
  const releaseOptions = (releases.data?.releases ?? []).map((r) => ({
    value: r.id,
    label: r.name,
  }));
  return [
    {
      field: 'status',
      name: 'Status',
      any: 'Any status',
      options: BOARD_COLUMNS.map((s: IssueStatus) => ({ value: s, label: statusLabel(s) })),
    },
    {
      field: 'priority',
      name: 'Priority',
      any: 'Any priority',
      options: ISSUE_PRIORITIES.map((p: IssuePriority) => ({ value: p, label: priorityLabel(p) })),
    },
    {
      field: 'assigneeId',
      name: 'Assignee',
      any: 'Anyone',
      options: [
        // Work nobody has taken yet, for triage and planning.
        { value: NO_ASSIGNEE, label: 'No one' },
        ...(members.data?.members ?? []).map((m) => ({ value: m.userId, label: m.name })),
      ],
    },
    {
      field: 'labelId',
      name: 'Label',
      any: 'Any label',
      // Work nobody has sorted yet, for triage.
      options: [
        { value: NO_LABEL, label: 'No labels' },
        ...labels.map((l) => ({ value: l.id, label: l.name })),
      ],
    },
    { field: 'due', name: 'Due', any: 'Any due day', options: DUE_OPTIONS },
    { field: 'estimate', name: 'Estimate', any: 'Any estimate', options: ESTIMATE_OPTIONS },
    { field: 'stuck', name: 'Stuck', any: 'Any work', options: STUCK_OPTIONS },
    { field: 'blocked', name: 'Blocked', any: 'Any work', options: BLOCKED_OPTIONS },
    ...(cycleOptions.length > 0
      ? ([
          {
            field: 'cycleId',
            name: 'Cycle',
            any: 'Any cycle',
            // Not planned yet, for grooming the backlog into the next cycle.
            options: [{ value: NO_CYCLE, label: 'No cycle' }, ...cycleOptions],
          },
          { field: 'carried', name: 'Carried', any: 'Any work', options: CARRIED_OPTIONS },
        ] as FilterChoice[])
      : []),
    ...(releaseOptions.length > 0
      ? ([
          {
            field: 'releaseId',
            name: 'Release',
            any: 'Any release',
            options: [{ value: NO_RELEASE, label: 'No release' }, ...releaseOptions],
          },
        ] as FilterChoice[])
      : []),
  ];
}

/** By due day, on your own calendar; overdue counts only work still open. */
const DUE_OPTIONS = [
  { value: 'overdue', label: 'Overdue' },
  { value: 'today', label: 'Due today' },
  { value: 'week', label: 'Due this week' },
  { value: 'none', label: 'No due day' },
];

/** By estimate; over it means more time logged than it was estimated to take. */
const ESTIMATE_OPTIONS = [
  { value: 'set', label: 'Estimated' },
  { value: 'none', label: 'No estimate' },
  { value: 'over', label: 'Over its estimate' },
];

/** Work a week or more in progress or in review: what has stalled. */
const STUCK_OPTIONS = [{ value: 'yes', label: 'Stuck a week or more' }];

/** By what it waits on: held up by unfinished work, or by nothing. */
const BLOCKED_OPTIONS = [
  { value: 'yes', label: 'Waiting on others' },
  { value: 'no', label: 'Not waiting' },
];

/** Work moved on from an earlier cycle unfinished: what keeps slipping. */
const CARRIED_OPTIONS = [{ value: 'yes', label: 'Carried over' }];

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

/**
 * The project's saved views: pick one (its filter, in its layout), keep the
 * current filter and layout, or delete the one in use.
 */
function SavedViews({
  workspaceId,
  projectId,
  filter,
  layout,
  onChange,
  onPickView,
  canEdit,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  layout: BoardLayout;
  onChange: (next: BoardFilter) => void;
  onPickView: (filter: BoardFilter, layout: BoardLayout) => void;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const key = ['views', workspaceId, projectId];
  const views = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['savedViews.list'], { params: { workspaceId, projectId } }),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const remove = useMutation({
    mutationFn: (viewId: string) =>
      call(contracts['savedViews.delete'], { params: { workspaceId, viewId } }),
    onSuccess: refresh,
  });

  const all = views.data?.views ?? [];
  // A filter and layout together are unique per project, so at most one view
  // matches; the plain board is never a view.
  const shaped = isFiltered(filter) || isLaidOut(layout);
  const current = shaped
    ? all.find((view) => sameFilter(view.filter, filter) && sameLayout(view.layout, layout))
    : undefined;

  let action: ReactNode = null;
  if (canEdit && current) {
    action = (
      <DeleteButton
        kind="saved view"
        name={current.name}
        onConfirm={() => remove.mutateAsync(current.id).then(() => undefined)}
      />
    );
  } else if (canEdit && shaped) {
    action = (
      <SaveView
        workspaceId={workspaceId}
        projectId={projectId}
        filter={filter}
        layout={layout}
        onSaved={refresh}
      />
    );
  }

  return (
    <>
      {all.length > 0 && (
        <select
          value={current?.id ?? ''}
          onChange={(event) => {
            const view = all.find((v) => v.id === event.target.value);
            if (view) onPickView(view.filter, view.layout);
            else onChange({});
          }}
          aria-label="Saved view"
          data-shortcut="views"
          className={[
            FIELD_CLASS,
            '!w-auto max-w-48 rounded-full px-3',
            current ? 'border-accent/60 text-content' : '',
          ].join(' ')}
        >
          <option value="">{shaped && !current ? 'Unsaved view' : 'All issues'}</option>
          {all.map((view) => (
            <option key={view.id} value={view.id}>
              {view.name}
            </option>
          ))}
        </select>
      )}
      {action}
      {remove.error && (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(remove.error as Error).message}
        </p>
      )}
    </>
  );
}

/** Two layouts that show the board the same way. */
function sameLayout(a: BoardLayout, b: BoardLayout): boolean {
  return JSON.stringify(plainLayout(a)) === JSON.stringify(plainLayout(b));
}

/** Name the current filter and layout and keep them as a view. */
function SaveView({
  workspaceId,
  projectId,
  filter,
  layout,
  onSaved,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  layout: BoardLayout;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const save = useMutation({
    mutationFn: () =>
      call(contracts['savedViews.create'], {
        params: { workspaceId, projectId },
        body: { name: name.trim(), filter, layout },
      }),
    onSuccess: () => {
      setName('');
      setOpen(false);
      onSaved();
    },
  });

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        // The board's V key (C2) lands here when there is no view to pick yet.
        data-shortcut="views"
        className={TOOL_BUTTON}
      >
        Save view…
      </button>
    );
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) save.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        name="view-name"
        autoComplete="off"
        maxLength={60}
        // biome-ignore lint/a11y/noAutofocus: opened on purpose by the button just pressed
        autoFocus
        placeholder="Name it, e.g. My urgent work…"
        aria-label="View name"
        className={`${FIELD_CLASS} max-w-xs flex-1 basis-48`}
      />
      <button
        type="submit"
        disabled={save.isPending || !name.trim()}
        className={`h-11 rounded-md bg-accent px-3 text-sm font-medium text-accent-contrast hover:bg-accent-hover sm:h-8 sm:text-xs ${SOLID_DISABLED}`}
      >
        {save.isPending ? 'Saving…' : 'Save'}
      </button>
      <button
        type="button"
        onClick={() => {
          save.reset();
          setOpen(false);
        }}
        className={TOOL_BUTTON}
      >
        Cancel
      </button>
      {save.error && (
        <p role="alert" className="w-full text-xs text-danger-soft">
          {(save.error as Error).message}
        </p>
      )}
    </form>
  );
}
