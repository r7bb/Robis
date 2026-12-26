'use client';

import { SquaresFourIcon } from '@phosphor-icons/react';
import {
  DASHBOARD_NAME_MAX,
  type DashboardWidget,
  mayViewWidget,
  type Role,
  STARTER_WIDGETS,
} from '@robis/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { type Dashboard, dashboardHref, splitDashboards } from './dashboard-model.ts';
import { useCreateDashboard, useDashboards } from './use-dashboards.ts';

/**
 * Dashboards: yours, then those others shared with the workspace. Anyone who
 * reads Insights makes one by naming it, or starts with the usual few views.
 */
export function DashboardsList({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const list = useDashboards(workspaceId);
  const { mine, shared } = splitDashboards(list.data?.dashboards ?? []);
  const none = list.isSuccess && mine.length === 0 && shared.length === 0;

  return (
    <div className="space-y-8">
      <NewDashboard workspaceId={workspaceId} />
      {list.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('dashboards.listFailed')}
        </p>
      ) : null}
      {list.isPending ? <LoadingRows /> : null}
      {none ? <NoDashboards workspaceId={workspaceId} role={role} /> : null}
      <Group workspaceId={workspaceId} title={t('dashboards.yours')} dashboards={mine} />
      <Group workspaceId={workspaceId} title={t('dashboards.shared')} dashboards={shared} />
    </div>
  );
}

function Group({
  workspaceId,
  title,
  dashboards,
}: {
  workspaceId: string;
  title: string;
  dashboards: readonly Dashboard[];
}) {
  if (dashboards.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2 className="text-xs font-medium text-muted">{title}</h2>
      <ul className="mt-2 grid gap-2.5 sm:grid-cols-2">
        {dashboards.map((dashboard) => (
          <li key={dashboard.id}>
            <DashboardRow workspaceId={workspaceId} dashboard={dashboard} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function DashboardRow({ workspaceId, dashboard }: { workspaceId: string; dashboard: Dashboard }) {
  const { t, plural } = useT();
  const who = dashboard.mine
    ? dashboard.shared
      ? t('dashboards.sharedShort')
      : t('dashboards.onlyYou')
    : (dashboard.ownerName ?? t('dashboards.deletedUser'));
  return (
    <Link
      href={dashboardHref(workspaceId, dashboard.id)}
      className="group block rounded-xl border border-line/70 bg-raised px-4 py-3.5 shadow-card transition-[border-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:border-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.995]"
    >
      <span className="block truncate text-sm font-medium text-content group-hover:underline">
        {dashboard.name}
      </span>
      <span className="mt-0.5 block text-xs tabular-nums text-faint">
        {plural('dashboards.views', dashboard.widgets.length, {
          count: String(dashboard.widgets.length),
        })}
        {' · '}
        {who}
      </span>
    </Link>
  );
}

function LoadingRows() {
  return (
    <ul aria-hidden="true" className="grid gap-2.5 sm:grid-cols-2">
      {[0, 1].map((n) => (
        <li key={n} className="h-[4.25rem] rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </ul>
  );
}

/** What a dashboard is for in one line, and the usual few views to start from. */
function NoDashboards({ workspaceId, role }: { workspaceId: string; role: Role | undefined }) {
  const { t } = useT();
  const router = useRouter();
  const create = useCreateDashboard(workspaceId);
  const starter: DashboardWidget[] = role
    ? STARTER_WIDGETS.filter((widget) => mayViewWidget(role, widget.kind))
    : [];
  return (
    <div
      data-empty="dashboards"
      className="rounded-xl border border-line/60 bg-raised px-5 py-6 text-center shadow-card sm:px-8 sm:py-9"
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-3 grid size-10 place-items-center rounded-lg border border-accent/25 bg-accent/10 text-accent-soft sm:mb-4"
      >
        <SquaresFourIcon size={20} weight="duotone" />
      </span>
      <p className="mx-auto max-w-[46ch] text-pretty text-sm leading-relaxed text-muted">
        {t('dashboards.noneLine')}
      </p>
      <div className="mt-4 sm:mt-5">
        <Button
          variant="primary"
          disabled={!role || create.isPending}
          onClick={() =>
            create.mutate(
              { name: t('dashboards.starterName'), widgets: starter },
              {
                onSuccess: ({ dashboard }) => router.push(dashboardHref(workspaceId, dashboard.id)),
              },
            )
          }
        >
          {t('dashboards.starter')}
        </Button>
      </div>
      {create.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {(create.error as Error).message}
        </p>
      ) : null}
    </div>
  );
}

/** Make a dashboard by its name, then go to it to pin views. */
function NewDashboard({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [name, setName] = useState('');
  const create = useCreateDashboard(workspaceId);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || create.isPending) return;
    create.mutate(
      { name: name.trim() },
      { onSuccess: ({ dashboard }) => router.push(dashboardHref(workspaceId, dashboard.id)) },
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('dashboards.newLabel')}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label={t('dashboards.nameLabel')}
        autoComplete="off"
        placeholder={t('dashboards.newPlaceholder')}
        maxLength={DASHBOARD_NAME_MAX}
        className="h-9 min-w-0 flex-1 basis-56 rounded-md border border-line bg-surface px-2.5 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
      />
      <Button type="submit" variant="primary" disabled={!name.trim() || create.isPending}>
        {t('dashboards.make')}
      </Button>
      {create.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(create.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
