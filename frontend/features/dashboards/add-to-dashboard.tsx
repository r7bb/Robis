'use client';

import { PushPinIcon } from '@phosphor-icons/react';
import { addDashboardWidget, DASHBOARD_WIDGETS_MAX, type DashboardWidget } from '@robis/shared';
import { useRef, useState } from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { roomFor } from './dashboard-model.ts';
import { useCreateDashboard, useDashboards, useUpdateDashboard } from './use-dashboards.ts';

/**
 * Add to dashboard, beside an Insights view's heading: a menu of the
 * dashboards the reader may change that have room, and a new one, each
 * pinning the view as it is shown now. The menu says when it is done; the
 * Insights page stays where it is.
 */
export function AddToDashboard({
  workspaceId,
  widget,
}: {
  workspaceId: string;
  widget: DashboardWidget;
}) {
  const { t } = useT();
  const [at, setAt] = useState<MenuPoint | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const list = useDashboards(workspaceId);
  const update = useUpdateDashboard(workspaceId);
  const create = useCreateDashboard(workspaceId);
  const open = at !== null;
  const label = t('dashboards.addTo');

  const into = roomFor(list.data?.dashboards ?? [], DASHBOARD_WIDGETS_MAX).map((dashboard) => ({
    label: dashboard.name,
    group: t('dashboards.addToGroup'),
    done: t('dashboards.added'),
    failed: t('dashboards.addFailed'),
    run: () =>
      update.mutateAsync({
        dashboardId: dashboard.id,
        patch: { widgets: addDashboardWidget(dashboard.widgets, widget) },
      }),
  }));
  const fresh = {
    label: t('dashboards.addToNew'),
    done: t('dashboards.added'),
    failed: t('dashboards.addFailed'),
    run: () => create.mutateAsync({ name: t('dashboards.starterName'), widgets: [widget] }),
  };

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          if (open) {
            setAt(null);
            return;
          }
          const box = event.currentTarget.getBoundingClientRect();
          setAt({ x: box.right, y: box.bottom + 4, align: 'end' });
        }}
        className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-faint transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-expanded:bg-content/5 aria-expanded:text-content"
      >
        <PushPinIcon size={14} aria-hidden="true" />
      </button>
      <ActionMenu
        at={at}
        opener={opener}
        label={label}
        actions={[...into, fresh]}
        onClose={() => setAt(null)}
      />
    </>
  );
}
