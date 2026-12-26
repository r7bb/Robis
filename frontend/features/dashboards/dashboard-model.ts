import type {
  BreakdownMeasure,
  BreakdownPeriod,
  BreakdownSlice,
  contracts,
  DashboardWidget,
  DashboardWidgetKind,
  ResponseOf,
} from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { MEASURE_NAMES, PERIOD_NAMES, SLICE_NAMES } from '../insights/breakdown-model.ts';

/**
 * Dashboards as the web app words and arranges them: pure, so what a
 * widget says of itself and how a new one is put together are tested
 * without a browser.
 */

export type Dashboard = ResponseOf<(typeof contracts)['dashboards.get']>['dashboard'];

export const dashboardsKey = (workspaceId: string) => ['dashboards', workspaceId] as const;
export const dashboardKey = (workspaceId: string, dashboardId: string) =>
  ['dashboards', workspaceId, dashboardId] as const;

export const dashboardHref = (workspaceId: string, dashboardId: string) =>
  `/workspaces/${workspaceId}/dashboards/${dashboardId}`;

/** Each view by the heading Insights gives it. */
export const WIDGET_NAMES: Record<DashboardWidgetKind, MessageKey> = {
  flow: 'insights.flow.heading',
  throughput: 'dashboards.kind.throughput',
  cycles: 'insights.cycles.heading',
  workload: 'workload.title',
  breakdown: 'insights.breakdown.heading',
  triage: 'triage.title',
  health: 'insights.health.heading',
};

/** The views that can keep to one board. */
const BOARD_KINDS: ReadonlySet<DashboardWidgetKind> = new Set([
  'flow',
  'throughput',
  'cycles',
  'breakdown',
  'triage',
]);

export function takesBoard(kind: DashboardWidgetKind): boolean {
  return BOARD_KINDS.has(kind);
}

/** What a new widget is made from: the view, and the choices the picker shows. */
export type WidgetChoices = {
  kind: DashboardWidgetKind;
  /** Empty for every board. */
  projectId: string;
  measure: BreakdownMeasure;
  slice: BreakdownSlice;
  period: BreakdownPeriod;
};

export const FIRST_CHOICES: WidgetChoices = {
  kind: 'flow',
  projectId: '',
  measure: 'open',
  slice: 'label',
  period: '4w',
};

/** The widget the picker's choices make, with only the options its view takes. */
export function widgetOf(choices: WidgetChoices): DashboardWidget {
  const board =
    takesBoard(choices.kind) && choices.projectId ? { projectId: choices.projectId } : {};
  switch (choices.kind) {
    case 'breakdown':
      return {
        kind: 'breakdown',
        options: {
          measure: choices.measure,
          slice: choices.slice,
          period: choices.period,
          ...board,
        },
      };
    case 'workload':
    case 'health':
      return { kind: choices.kind, options: {} };
    default:
      return { kind: choices.kind, options: board };
  }
}

/** The board a widget keeps to, if any. */
function widgetBoard(widget: DashboardWidget): string | undefined {
  return 'projectId' in widget.options ? widget.options.projectId : undefined;
}

/**
 * A line on what a widget shows beyond its heading: which board, and a
 * breakdown's choices. Null for a view that is always the whole workspace.
 */
export function widgetSummary(
  widget: DashboardWidget,
  boards: ReadonlyMap<string, string>,
  locale: Locale = 'en',
): string | null {
  if (!takesBoard(widget.kind)) return null;
  const projectId = widgetBoard(widget);
  const parts = [
    projectId
      ? (boards.get(projectId) ?? translate(locale, 'dashboards.someBoard'))
      : translate(locale, 'dashboards.allBoards'),
  ];
  if (widget.kind === 'breakdown') {
    const { measure, slice, period } = widget.options;
    parts.push(
      translate(locale, 'dashboards.breakdownLine', {
        measure: translate(locale, MEASURE_NAMES[measure]),
        slice: translate(locale, SLICE_NAMES[slice]).toLocaleLowerCase(locale),
        period: translate(locale, PERIOD_NAMES[period]).toLocaleLowerCase(locale),
      }),
    );
  }
  return parts.join(' · ');
}

/**
 * A key for each widget that stays with it as it moves: its view and
 * choices, and which of several alike it is, so the same view twice still
 * gets two.
 */
export function widgetKeys(widgets: readonly DashboardWidget[]): string[] {
  const seen = new Map<string, number>();
  return widgets.map((widget) => {
    const base = `${widget.kind}:${JSON.stringify(widget.options)}`;
    const nth = seen.get(base) ?? 0;
    seen.set(base, nth + 1);
    return `${base}#${nth}`;
  });
}

/** Yours first, then those others shared with the workspace. */
export function splitDashboards<T extends { mine: boolean }>(dashboards: readonly T[]) {
  return {
    mine: dashboards.filter((dashboard) => dashboard.mine),
    shared: dashboards.filter((dashboard) => !dashboard.mine),
  };
}

/** Dashboards a view can be added to: those the reader may change that have room. */
export function roomFor<T extends { canChange: boolean; widgets: readonly unknown[] }>(
  dashboards: readonly T[],
  max: number,
): T[] {
  return dashboards.filter((dashboard) => dashboard.canChange && dashboard.widgets.length < max);
}
