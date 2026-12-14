'use client';

import {
  BOARD_COLUMNS,
  type BoardFilter,
  contracts,
  ISSUE_PRIORITIES,
  type IssuePriority,
  type IssueStatus,
  NO_ASSIGNEE,
  NO_LABEL,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { priorityLabel, statusLabel } from '../../components/ui/badges.tsx';
import { call } from '../../lib/api.ts';
import { isFiltered, sameFilter, toggleMine, withField } from '../../lib/board-filter.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useCycles } from '../cycles/use-cycles.ts';
import { useReleases } from '../releases/use-releases.ts';

/**
 * The board's filter bar (C1): narrow by status, priority, assignee and
 * label, pick a saved view, and (for members) keep the current filter as a
 * view of its own. The filter itself lives in the URL; this only edits it.
 */

const FIELD_CLASS =
  'h-8 w-full min-w-0 truncate rounded-md border border-line bg-surface px-2 py-1 text-xs text-muted outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
const QUIET_BUTTON =
  'rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft disabled:opacity-50';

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
      className={`${FIELD_CLASS} hover:text-content ${on ? 'border-accent/60 text-content' : ''}`}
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
  canEdit,
  labels,
  children,
  alsoOn = 0,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  onChange: (next: BoardFilter) => void;
  canEdit: boolean;
  labels: readonly { id: string; name: string }[];
  /** Shown below the filters and folded with them on a phone: the board's order. */
  children?: ReactNode;
  /** Choices among `children` that are on (a sort), counted on the Filters button. */
  alsoOn?: number;
}) {
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });

  const statuses: Option[] = BOARD_COLUMNS.map((s: IssueStatus) => ({
    value: s,
    label: statusLabel(s),
  }));
  const priorities: Option[] = ISSUE_PRIORITIES.map((p: IssuePriority) => ({
    value: p,
    label: priorityLabel(p),
  }));
  const people: Option[] = [
    // Work nobody has taken yet, for triage and planning.
    { value: NO_ASSIGNEE, label: 'No one' },
    ...(members.data?.members ?? []).map((m) => ({ value: m.userId, label: m.name })),
  ];
  const labelOptions: Option[] = [
    // Work nobody has sorted yet, for triage.
    { value: NO_LABEL, label: 'No labels' },
    ...labels.map((l) => ({ value: l.id, label: l.name })),
  ];
  const [unfolded, setUnfolded] = useState(false);
  const fieldsId = useId();
  const active = Object.values(filter).filter(Boolean).length + alsoOn;
  return (
    <>
      {/* One grid of equal cells: however the window is sized, the controls
        line up in columns instead of wrapping into ragged rows. */}
      <fieldset className="mt-6 grid grid-cols-2 items-center gap-2 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]">
        <legend className="sr-only">Filter and order the board</legend>
        <SavedViews
          workspaceId={workspaceId}
          projectId={projectId}
          filter={filter}
          onChange={onChange}
          canEdit={canEdit}
        />
        <MineButton filter={filter} onChange={onChange} />
        {/* On a phone the fields fold behind one button, so the cards are not
          pushed three rows down the screen; wider, they are always there. */}
        <button
          type="button"
          data-filters-toggle
          aria-expanded={unfolded}
          aria-controls={fieldsId}
          onClick={() => setUnfolded((was) => !was)}
          className={[
            FIELD_CLASS,
            'hover:text-content sm:hidden',
            active > 0 ? 'border-accent/60 text-content' : '',
          ].join(' ')}
        >
          {unfolded ? 'Hide filters' : active > 0 ? `Filters · ${active}` : 'Filters'}
        </button>
        <div id={fieldsId} className={unfolded ? 'contents' : 'hidden sm:contents'}>
          <FilterSelect
            label="Status"
            shortcut="filter"
            any="Any status"
            value={filter.status}
            options={statuses}
            onChange={(v) => onChange(withField(filter, 'status', v))}
          />
          <FilterSelect
            label="Priority"
            any="Any priority"
            value={filter.priority}
            options={priorities}
            onChange={(v) => onChange(withField(filter, 'priority', v))}
          />
          <FilterSelect
            label="Assignee"
            any="Anyone"
            value={filter.assigneeId}
            options={people}
            onChange={(v) => onChange(withField(filter, 'assigneeId', v))}
          />
          <FilterSelect
            label="Label"
            any="Any label"
            value={filter.labelId}
            options={labelOptions}
            onChange={(v) => onChange(withField(filter, 'labelId', v))}
          />
          <FilterSelect
            label="Due"
            any="Any due day"
            value={filter.due}
            options={DUE_OPTIONS}
            onChange={(v) => onChange(withField(filter, 'due', v))}
          />
          <FilterSelect
            label="Estimate"
            any="Any estimate"
            value={filter.estimate}
            options={ESTIMATE_OPTIONS}
            onChange={(v) => onChange(withField(filter, 'estimate', v))}
          />
          <CycleAndReleaseFilters
            workspaceId={workspaceId}
            projectId={projectId}
            filter={filter}
            onChange={onChange}
          />
        </div>
        {isFiltered(filter) && (
          <button
            type="button"
            onClick={() => onChange({})}
            className={`${QUIET_BUTTON} justify-self-start`}
          >
            Clear filters
          </button>
        )}
        {children ? (
          <div className={unfolded ? 'contents' : 'hidden sm:contents'}>{children}</div>
        ) : null}
      </fieldset>
    </>
  );
}

/** By due day, on your own calendar; overdue counts only work still open. */
const DUE_OPTIONS: Option[] = [
  { value: 'overdue', label: 'Overdue' },
  { value: 'today', label: 'Due today' },
  { value: 'week', label: 'Due this week' },
  { value: 'none', label: 'No due day' },
];

/** Work moved on from an earlier cycle unfinished: what keeps slipping. */
/** By estimate; over it means more time logged than it was estimated to take. */
const ESTIMATE_OPTIONS: Option[] = [
  { value: 'set', label: 'Estimated' },
  { value: 'none', label: 'No estimate' },
  { value: 'over', label: 'Over its estimate' },
];

const CARRIED_OPTIONS: Option[] = [{ value: 'yes', label: 'Carried over' }];

/** The cycle, carried-work and release filters: their places kept while what they offer loads. */
function CycleAndReleaseFilters({
  workspaceId,
  projectId,
  filter,
  onChange,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  onChange: (next: BoardFilter) => void;
}) {
  const cycles = useCycles(workspaceId, projectId);
  const cycleOptions: Option[] = (cycles.data?.cycles ?? []).map((c) => ({
    value: c.id,
    label: c.name,
  }));
  const releases = useReleases(workspaceId);
  const releaseOptions: Option[] = (releases.data?.releases ?? []).map((r) => ({
    value: r.id,
    label: r.name,
  }));

  return (
    <>
      {/* Held as a still, empty select while cycles and releases load, so the
          row is the shape it will be and the board below does not jump. */}
      {cycles.isPending ? <PendingSelect any="Any cycle" /> : null}
      {cycles.isPending ? <PendingSelect any="Any work" /> : null}
      {cycleOptions.length > 0 ? (
        <FilterSelect
          label="Cycle"
          any="Any cycle"
          value={filter.cycleId}
          options={cycleOptions}
          onChange={(v) => onChange(withField(filter, 'cycleId', v))}
        />
      ) : null}
      {cycleOptions.length > 0 ? (
        <FilterSelect
          label="Carried"
          any="Any work"
          value={filter.carried}
          options={CARRIED_OPTIONS}
          onChange={(v) => onChange(withField(filter, 'carried', v))}
        />
      ) : null}
      {releases.isPending ? <PendingSelect any="Any release" /> : null}
      {releaseOptions.length > 0 ? (
        <FilterSelect
          label="Release"
          any="Any release"
          value={filter.releaseId}
          options={releaseOptions}
          onChange={(v) => onChange(withField(filter, 'releaseId', v))}
        />
      ) : null}
    </>
  );
}

/** A filter not ready yet: its place kept, not offered. */
function PendingSelect({ any }: { any: string }) {
  return (
    <select disabled aria-hidden="true" tabIndex={-1} className={`${FIELD_CLASS} opacity-50`}>
      <option>{any}</option>
    </select>
  );
}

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

/** The project's saved views: pick one, keep the current filter, or delete the one in use. */
function SavedViews({
  workspaceId,
  projectId,
  filter,
  onChange,
  canEdit,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  onChange: (next: BoardFilter) => void;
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
  // Filters are unique per project, so at most one view matches; the bare
  // board is never a view.
  const current = isFiltered(filter)
    ? all.find((view) => sameFilter(view.filter, filter))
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
  } else if (canEdit && isFiltered(filter)) {
    action = (
      <SaveView workspaceId={workspaceId} projectId={projectId} filter={filter} onSaved={refresh} />
    );
  }

  return (
    <>
      {all.length > 0 && (
        <select
          value={current?.id ?? ''}
          onChange={(event) => {
            const view = all.find((v) => v.id === event.target.value);
            onChange(view ? view.filter : {});
          }}
          aria-label="Saved view"
          data-shortcut="views"
          className={[FIELD_CLASS, current ? 'border-accent/60 text-content' : ''].join(' ')}
        >
          <option value="">
            {isFiltered(filter) && !current ? 'Unsaved filter' : 'All issues'}
          </option>
          {all.map((view) => (
            <option key={view.id} value={view.id}>
              {view.name}
            </option>
          ))}
        </select>
      )}
      {action}
      {remove.error && (
        <p role="alert" className="col-span-full text-xs text-danger-soft">
          {(remove.error as Error).message}
        </p>
      )}
    </>
  );
}

/** Name the current filter and keep it as a view. */
function SaveView({
  workspaceId,
  projectId,
  filter,
  onSaved,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const save = useMutation({
    mutationFn: () =>
      call(contracts['savedViews.create'], {
        params: { workspaceId, projectId },
        body: { name: name.trim(), filter },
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
        className={`${QUIET_BUTTON} justify-self-start`}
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
    <form onSubmit={onSubmit} className="col-span-full flex flex-wrap items-center gap-2">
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
        className="rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
      >
        {save.isPending ? 'Saving…' : 'Save'}
      </button>
      <button
        type="button"
        onClick={() => {
          save.reset();
          setOpen(false);
        }}
        className={QUIET_BUTTON}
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
