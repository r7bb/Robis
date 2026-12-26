'use client';

import { ArrowDownIcon, ArrowUpIcon, XIcon } from '@phosphor-icons/react';
import {
  addDashboardWidget,
  contracts,
  DASHBOARD_NAME_MAX,
  DASHBOARD_WIDGETS_MAX,
  type DashboardWidget,
  mayViewWidget,
  moveDashboardWidget,
  type Role,
  removeDashboardWidget,
  STARTER_WIDGETS,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { Button } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { EditableName } from '../initiatives/initiative-fields.tsx';
import { type Dashboard, WIDGET_NAMES, widgetKeys, widgetSummary } from './dashboard-model.ts';
import {
  type DashboardPatch,
  useDashboard,
  useDeleteDashboard,
  useUpdateDashboard,
} from './use-dashboards.ts';
import { WidgetPicker } from './widget-picker.tsx';
import { WidgetView } from './widget-view.tsx';

const BACK =
  'rounded text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * One dashboard: its views in a grid, two across on a wide screen and one
 * on a phone, each the Insights view it names. Whoever may change it
 * renames it in place, shares it or keeps it to themselves, and in Edit
 * adds views, removes them and moves them up or down. Each change is saved
 * as it is made.
 */
export function DashboardView({
  workspaceId,
  dashboardId,
  role,
}: {
  workspaceId: string;
  dashboardId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const detail = useDashboard(workspaceId, dashboardId);
  usePageTitle(detail.data?.dashboard.name, t('nav.dashboards'));

  const back = (
    <Link href={`/workspaces/${workspaceId}/dashboards`} className={BACK}>
      <span aria-hidden="true">← </span>
      {t('dashboards.all')}
    </Link>
  );

  if (detail.isError) {
    const gone = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <Frame>
        {back}
        <p role="alert" className="mt-6 text-sm text-muted">
          {gone ? t('dashboards.gone') : t('dashboards.failed')}
        </p>
      </Frame>
    );
  }
  return (
    <Frame>
      {back}
      {detail.data ? (
        <Shown workspaceId={workspaceId} dashboard={detail.data.dashboard} role={role} />
      ) : (
        <Loading />
      )}
    </Frame>
  );
}

function Loading() {
  return (
    <>
      <div aria-hidden="true" className="mt-6 h-8 w-1/2 rounded-md bg-raised" />
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {[0, 1].map((n) => (
          <div
            key={n}
            aria-hidden="true"
            className="h-40 animate-pulse rounded-xl border border-line/50 bg-raised/60 motion-reduce:animate-none"
          />
        ))}
      </div>
    </>
  );
}

/** The dashboard once it has loaded: its name, who sees it, its views, and the ways to change it. */
function Shown({
  workspaceId,
  dashboard,
  role,
}: {
  workspaceId: string;
  dashboard: Dashboard;
  role: Role | undefined;
}) {
  const { t } = useT();
  const update = useUpdateDashboard(workspaceId);
  const [editing, setEditing] = useState(false);
  const save = (patch: DashboardPatch) => update.mutate({ dashboardId: dashboard.id, patch });
  const empty = dashboard.widgets.length === 0;
  const { canChange } = dashboard;
  return (
    <>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <EditableName
            name={dashboard.name}
            canEdit={canChange}
            onSave={(name) => save({ name })}
            renameLabel={t('dashboards.rename')}
            fieldLabel={t('dashboards.nameLabel')}
            maxLength={DASHBOARD_NAME_MAX}
          />
        </div>
        {canChange && !empty ? (
          <Button
            size="sm"
            variant={editing ? 'primary' : 'secondary'}
            aria-pressed={editing}
            onClick={() => setEditing((on) => !on)}
            className="mt-1"
          >
            {editing ? t('dashboards.done') : t('dashboards.edit')}
          </Button>
        ) : null}
      </div>
      <Sharing dashboard={dashboard} onChange={(shared) => save({ shared })} />
      {update.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {(update.error as Error).message}
        </p>
      ) : null}

      {empty ? (
        <EmptyDashboard
          dashboard={dashboard}
          role={role}
          onStarter={(widgets) => save({ widgets })}
          onAddOne={() => setEditing(true)}
        />
      ) : (
        <Widgets
          workspaceId={workspaceId}
          dashboard={dashboard}
          role={role}
          editing={editing}
          onChange={(widgets) => save({ widgets })}
        />
      )}

      {editing && canChange && role ? (
        <AddView
          workspaceId={workspaceId}
          role={role}
          full={dashboard.widgets.length >= DASHBOARD_WIDGETS_MAX}
          busy={update.isPending}
          onAdd={(widget) => save({ widgets: addDashboardWidget(dashboard.widgets, widget) })}
        />
      ) : null}

      {canChange ? <DeleteDashboard workspaceId={workspaceId} dashboard={dashboard} /> : null}
    </>
  );
}

/** Wide enough for two views side by side. */
function Frame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">{children}</div>;
}

/** The active boards, by name, for the views that keep to one. */
function useBoards(workspaceId: string) {
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  return useMemo(() => {
    const all = projects.data?.projects ?? [];
    return {
      active: all.filter((board) => !board.archived),
      names: new Map(all.map((board) => [board.id, board.name])),
    };
  }, [projects.data]);
}

/** Who sees it: a switch for whoever may change it, a line for everyone else. */
function Sharing({
  dashboard,
  onChange,
}: {
  dashboard: Dashboard;
  onChange: (shared: boolean) => void;
}) {
  const { t } = useT();
  const labelId = useId();
  if (!dashboard.canChange) {
    return (
      <p className="mt-2 text-xs text-muted">
        {dashboard.ownerName
          ? t('dashboards.sharedBy', { name: dashboard.ownerName })
          : t('dashboards.sharedByGone')}
      </p>
    );
  }
  // Kept to nobody once its maker is gone, it would be lost to everyone.
  const ownerless = dashboard.ownerId === null;
  return (
    <div className="mt-3 flex items-start gap-3">
      <Switch
        checked={dashboard.shared}
        onChange={onChange}
        disabled={ownerless}
        labelledBy={labelId}
      />
      <div className="min-w-0">
        <p id={labelId} className="text-sm text-content">
          {t('dashboards.share')}
        </p>
        <p className="text-xs text-muted">
          {ownerless
            ? t('dashboards.ownerless')
            : dashboard.shared
              ? dashboard.mine
                ? t('dashboards.sharedNote')
                : t('dashboards.sharedByAdmin', { name: dashboard.ownerName ?? '' })
              : t('dashboards.privateNote')}
        </p>
      </div>
    </div>
  );
}

/** Nothing pinned yet: one plain line, and the usual few to start from. */
function EmptyDashboard({
  dashboard,
  role,
  onStarter,
  onAddOne,
}: {
  dashboard: Dashboard;
  role: Role | undefined;
  onStarter: (widgets: DashboardWidget[]) => void;
  onAddOne: () => void;
}) {
  const { t } = useT();
  if (!dashboard.canChange || !role) {
    return <p className="mt-8 text-sm text-muted">{t('dashboards.nothingHere')}</p>;
  }
  return (
    <div className="mt-8 rounded-xl border border-dashed border-line px-5 py-6">
      <p className="max-w-[65ch] text-pretty text-sm text-muted">{t('dashboards.emptyLine')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          onClick={() => onStarter(STARTER_WIDGETS.filter((w) => mayViewWidget(role, w.kind)))}
        >
          {t('dashboards.starter')}
        </Button>
        <Button size="sm" onClick={onAddOne}>
          {t('dashboards.addView')}
        </Button>
      </div>
    </div>
  );
}

/** The views in their order; in Edit, each with Move up, Move down and Remove. */
function Widgets({
  workspaceId,
  dashboard,
  role,
  editing,
  onChange,
}: {
  workspaceId: string;
  dashboard: Dashboard;
  role: Role | undefined;
  editing: boolean;
  onChange: (widgets: DashboardWidget[]) => void;
}) {
  const { t, locale } = useT();
  const { names } = useBoards(workspaceId);
  const { widgets } = dashboard;
  const keys = widgetKeys(widgets);
  // A moved view keeps the keyboard on the button that moved it.
  const [refocus, setRefocus] = useState<{ key: string; action: 'up' | 'down' } | null>(null);
  useEffect(() => {
    if (!refocus) return;
    const cell = document.querySelector(`[data-widget-key="${CSS.escape(refocus.key)}"]`);
    const wanted = cell?.querySelector<HTMLButtonElement>(`[data-action="${refocus.action}"]`);
    const other = cell?.querySelector<HTMLButtonElement>(
      `[data-action="${refocus.action === 'up' ? 'down' : 'up'}"]`,
    );
    (wanted && !wanted.disabled ? wanted : other)?.focus();
    setRefocus(null);
  }, [refocus]);

  const move = (index: number, step: -1 | 1) => {
    setRefocus({ key: keys[index]!, action: step === -1 ? 'up' : 'down' });
    onChange(moveDashboardWidget(widgets, index, step));
  };

  return (
    <ol className="mt-8 grid gap-x-6 gap-y-10 lg:grid-cols-2">
      {widgets.map((widget, index) => {
        const name = t(WIDGET_NAMES[widget.kind]);
        const summary = widgetSummary(widget, names, locale);
        return (
          <li key={keys[index]} data-widget-key={keys[index]} className="min-w-0">
            {editing ? (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-line/60 bg-surface px-2.5 py-1.5">
                <p className="min-w-0 truncate text-xs text-muted">
                  {summary ? `${name} · ${summary}` : name}
                </p>
                <div className="flex shrink-0 items-center gap-0.5">
                  <IconButton
                    action="up"
                    label={t('dashboards.moveUp', { name })}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpIcon size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    action="down"
                    label={t('dashboards.moveDown', { name })}
                    disabled={index === widgets.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownIcon size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    action="remove"
                    label={t('dashboards.remove', { name })}
                    onClick={() => onChange(removeDashboardWidget(widgets, index))}
                  >
                    <XIcon size={14} aria-hidden="true" />
                  </IconButton>
                </div>
              </div>
            ) : summary ? (
              <p className="mb-2 truncate text-xs text-faint">{summary}</p>
            ) : null}
            <WidgetView workspaceId={workspaceId} widget={widget} role={role} />
          </li>
        );
      })}
    </ol>
  );
}

function IconButton({
  action,
  label,
  disabled = false,
  onClick,
  children,
}: {
  action: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-action={action}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-7 w-7 place-items-center rounded-md text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

/** The picker for one more view, under the ones there. */
function AddView({
  workspaceId,
  role,
  full,
  busy,
  onAdd,
}: {
  workspaceId: string;
  role: Role;
  full: boolean;
  busy: boolean;
  onAdd: (widget: DashboardWidget) => void;
}) {
  const { active } = useBoards(workspaceId);
  return (
    <div className="mt-10">
      <WidgetPicker role={role} boards={active} full={full} busy={busy} onAdd={onAdd} />
    </div>
  );
}

function DeleteDashboard({
  workspaceId,
  dashboard,
}: {
  workspaceId: string;
  dashboard: Dashboard;
}) {
  const router = useRouter();
  const remove = useDeleteDashboard(workspaceId);
  return (
    <div className="mt-12 flex items-center justify-end gap-3 border-t border-line/60 pt-4">
      {remove.isError ? (
        <p role="alert" className="mr-auto text-xs text-danger-soft">
          {(remove.error as Error).message}
        </p>
      ) : null}
      <DeleteButton
        name={dashboard.name}
        kind="dashboard"
        onConfirm={async () => {
          await remove.mutateAsync(dashboard.id);
          router.push(`/workspaces/${workspaceId}/dashboards`);
        }}
      />
    </div>
  );
}
