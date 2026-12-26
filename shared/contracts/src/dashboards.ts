import { z } from 'zod';
import { BREAKDOWN_MEASURES, BREAKDOWN_PERIODS, BREAKDOWN_SLICES } from './http/insights.ts';
import { can, type Role } from './rbac.ts';
import { uuid } from './schemas.ts';

/**
 * Dashboards: the Insights views someone checks most, pinned in an order of
 * their own. Each widget is one of the views Insights already draws, with
 * the few choices that view takes (a board, a breakdown's measure). Nothing
 * new is worked out for a dashboard: each widget asks the same endpoint the
 * Insights page does.
 */

/** The longest name a dashboard takes. */
export const DASHBOARD_NAME_MAX = 60;
/** Widgets one dashboard holds at most. */
export const DASHBOARD_WIDGETS_MAX = 20;
/** Dashboards a workspace keeps at most, everyone's together. */
export const DASHBOARDS_MAX = 50;
/** At most this many of a workspace's dashboards are one person's, so no one fills it alone. */
export const DASHBOARDS_PER_PERSON_MAX = 20;

/** Every view a dashboard can hold, in the order Insights shows them. */
export const DASHBOARD_WIDGET_KINDS = [
  'flow',
  'throughput',
  'cycles',
  'workload',
  'breakdown',
  'triage',
  'health',
] as const;
export type DashboardWidgetKind = (typeof DASHBOARD_WIDGET_KINDS)[number];

/** Only this board's figures; every board when left out. */
const boardOptions = z.object({ projectId: uuid.optional() }).strict();
const noOptions = z.object({}).strict();

export const breakdownOptions = z
  .object({
    measure: z.enum(BREAKDOWN_MEASURES),
    slice: z.enum(BREAKDOWN_SLICES),
    period: z.enum(BREAKDOWN_PERIODS),
    projectId: uuid.optional(),
  })
  .strict();
export type BreakdownOptions = z.infer<typeof breakdownOptions>;

/** One widget: which view, and the choices it was pinned with. */
export const dashboardWidgetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('flow'), options: boardOptions.default({}) }),
  z.object({ kind: z.literal('throughput'), options: boardOptions.default({}) }),
  z.object({ kind: z.literal('cycles'), options: boardOptions.default({}) }),
  z.object({ kind: z.literal('workload'), options: noOptions.default({}) }),
  z.object({ kind: z.literal('breakdown'), options: breakdownOptions }),
  z.object({ kind: z.literal('triage'), options: boardOptions.default({}) }),
  z.object({ kind: z.literal('health'), options: noOptions.default({}) }),
]);
export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>;

/** A dashboard's widgets, in order, within the cap. */
export const dashboardWidgetsSchema = z
  .array(dashboardWidgetSchema)
  .max(DASHBOARD_WIDGETS_MAX, `A dashboard holds up to ${DASHBOARD_WIDGETS_MAX} views`);

/** The views a new dashboard can start with: the ones most people look at first. */
export const STARTER_WIDGETS: readonly DashboardWidget[] = [
  { kind: 'flow', options: {} },
  { kind: 'workload', options: {} },
  { kind: 'cycles', options: {} },
  { kind: 'breakdown', options: { measure: 'open', slice: 'label', period: '4w' } },
];

/**
 * Stored widgets read back leniently: anything that no longer parses (a
 * view since retired, an option renamed) is dropped rather than failing the
 * whole dashboard, and never more than the cap.
 */
export function readDashboardWidgets(raw: unknown): DashboardWidget[] {
  if (!Array.isArray(raw)) return [];
  const kept: DashboardWidget[] = [];
  for (const item of raw) {
    const parsed = dashboardWidgetSchema.safeParse(item);
    if (parsed.success) kept.push(parsed.data);
    if (kept.length === DASHBOARD_WIDGETS_MAX) break;
  }
  return kept;
}

/** The boards the widgets name, each once, so the server can check they are this workspace's. */
export function widgetProjectIds(widgets: readonly DashboardWidget[]): string[] {
  const ids = new Set<string>();
  for (const widget of widgets) {
    const projectId = 'projectId' in widget.options ? widget.options.projectId : undefined;
    if (projectId) ids.add(projectId);
  }
  return [...ids];
}

/** The same widgets with one moved a step up (-1) or down (1); at either end, no change. */
export function moveDashboardWidget<T>(widgets: readonly T[], index: number, step: -1 | 1): T[] {
  const to = index + step;
  if (index < 0 || index >= widgets.length || to < 0 || to >= widgets.length) return [...widgets];
  const moved = [...widgets];
  [moved[index], moved[to]] = [moved[to]!, moved[index]!];
  return moved;
}

/** The same widgets without the one at `index`. */
export function removeDashboardWidget<T>(widgets: readonly T[], index: number): T[] {
  return widgets.filter((_, at) => at !== index);
}

/** The same widgets with one more at the end; unchanged once the dashboard is full. */
export function addDashboardWidget<T>(widgets: readonly T[], widget: T): T[] {
  if (widgets.length >= DASHBOARD_WIDGETS_MAX) return [...widgets];
  return [...widgets, widget];
}

/** Whoever made it sees it, and so does everyone in the workspace once it is shared. */
export function maySeeDashboard(
  userId: string,
  dashboard: { ownerId: string | null; shared: boolean },
): boolean {
  return dashboard.shared || dashboard.ownerId === userId;
}

/**
 * Whoever made a dashboard changes and deletes it, and an admin may change
 * a shared one too. One whose maker's account is gone is an admin's alone.
 */
export function mayChangeDashboard(
  role: Role,
  userId: string,
  dashboard: { ownerId: string | null; shared: boolean },
): boolean {
  if (dashboard.ownerId === userId) return true;
  return dashboard.shared && can(role, 'workspace:update');
}

/**
 * The views a role may pin, as Insights shows them: triage to those who
 * decide it, health to admins.
 */
export function widgetKindsFor(role: Role): DashboardWidgetKind[] {
  return DASHBOARD_WIDGET_KINDS.filter((kind) => mayViewWidget(role, kind));
}

/** Whether a role sees a widget's figures, as the Insights page has it. */
export function mayViewWidget(role: Role, kind: DashboardWidgetKind): boolean {
  if (kind === 'triage') return can(role, 'issue:create');
  if (kind === 'health') return can(role, 'health:read');
  return can(role, 'issue:read');
}
