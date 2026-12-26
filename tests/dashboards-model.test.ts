import { describe, expect, test } from 'bun:test';
import {
  addDashboardWidget,
  contracts,
  DASHBOARD_WIDGET_KINDS,
  DASHBOARD_WIDGETS_MAX,
  type DashboardWidget,
  dashboardWidgetSchema,
  mayChangeDashboard,
  maySeeDashboard,
  mayViewWidget,
  moveDashboardWidget,
  readDashboardWidgets,
  removeDashboardWidget,
  STARTER_WIDGETS,
  widgetKindsFor,
  widgetProjectIds,
} from '@robis/shared';
import {
  FIRST_CHOICES,
  roomFor,
  splitDashboards,
  widgetKeys,
  widgetOf,
  widgetSummary,
} from '@robis/web/features/dashboards/dashboard-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * Dashboards, the parts with no database: what a widget may be, how the
 * list is rearranged, who sees and changes one, what the API takes, how a
 * widget describes itself and how the trail reads.
 */

const BOARD = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';
const OTHER = '0b1c2d3e-4f50-4a61-8b72-c3d4e5f60718';
const flow: DashboardWidget = { kind: 'flow', options: {} };
const workload: DashboardWidget = { kind: 'workload', options: {} };
const breakdown: DashboardWidget = {
  kind: 'breakdown',
  options: { measure: 'done', slice: 'assignee', period: '12w', projectId: BOARD },
};

describe('a widget', () => {
  test('is one of the Insights views, with the options that view takes', () => {
    for (const kind of DASHBOARD_WIDGET_KINDS) {
      const options = kind === 'breakdown' ? breakdown.options : {};
      expect(dashboardWidgetSchema.safeParse({ kind, options }).success).toBe(true);
    }
    expect(dashboardWidgetSchema.safeParse({ kind: 'pie', options: {} }).success).toBe(false);
    // Options left out are none, where the view takes none it needs.
    expect(dashboardWidgetSchema.parse({ kind: 'flow' })).toEqual(flow);
  });

  test('refuses options its view does not take, or a board that is not an id', () => {
    expect(
      dashboardWidgetSchema.safeParse({ kind: 'workload', options: { projectId: BOARD } }).success,
    ).toBe(false);
    expect(
      dashboardWidgetSchema.safeParse({ kind: 'flow', options: { projectId: 'web' } }).success,
    ).toBe(false);
    expect(
      dashboardWidgetSchema.safeParse({ kind: 'flow', options: { colour: 'red' } }).success,
    ).toBe(false);
    expect(
      dashboardWidgetSchema.safeParse({ kind: 'breakdown', options: { measure: 'open' } }).success,
    ).toBe(false);
    expect(
      dashboardWidgetSchema.safeParse({
        kind: 'breakdown',
        options: { ...breakdown.options, period: '1y' },
      }).success,
    ).toBe(false);
  });

  test('stored ones are read back leniently: what no longer parses is dropped, never past the cap', () => {
    expect(readDashboardWidgets(null)).toEqual([]);
    expect(readDashboardWidgets({ kind: 'flow' })).toEqual([]);
    expect(readDashboardWidgets([flow, { kind: 'retired' }, 'flow', breakdown])).toEqual([
      flow,
      breakdown,
    ]);
    const many = Array.from({ length: DASHBOARD_WIDGETS_MAX + 5 }, () => flow);
    expect(readDashboardWidgets(many).length).toBe(DASHBOARD_WIDGETS_MAX);
  });

  test('the boards named are listed once each, for the server to check', () => {
    expect(
      widgetProjectIds([
        flow,
        breakdown,
        { kind: 'triage', options: { projectId: BOARD } },
        { kind: 'cycles', options: { projectId: OTHER } },
      ]),
    ).toEqual([BOARD, OTHER]);
    expect(widgetProjectIds([flow, workload])).toEqual([]);
  });
});

describe('arranging a dashboard', () => {
  const three = [flow, workload, breakdown];

  test('moves a widget up or down a step, and not past either end', () => {
    expect(moveDashboardWidget(three, 1, -1)).toEqual([workload, flow, breakdown]);
    expect(moveDashboardWidget(three, 1, 1)).toEqual([flow, breakdown, workload]);
    expect(moveDashboardWidget(three, 0, -1)).toEqual(three);
    expect(moveDashboardWidget(three, 2, 1)).toEqual(three);
    expect(moveDashboardWidget(three, 7, 1)).toEqual(three);
  });

  test('removes one and adds one at the end, never past the cap', () => {
    expect(removeDashboardWidget(three, 1)).toEqual([flow, breakdown]);
    expect(removeDashboardWidget(three, 9)).toEqual(three);
    expect(addDashboardWidget(three, workload)).toEqual([...three, workload]);
    const full: DashboardWidget[] = Array.from({ length: DASHBOARD_WIDGETS_MAX }, () => flow);
    expect(addDashboardWidget(full, workload)).toEqual(full);
  });

  test('leaves the list it was given as it was', () => {
    const before = [...three];
    moveDashboardWidget(three, 0, 1);
    removeDashboardWidget(three, 0);
    addDashboardWidget(three, flow);
    expect(three).toEqual(before);
  });

  test('keys each widget by what it is, so the same view twice gets two keys that move with them', () => {
    const keys = widgetKeys([flow, workload, flow]);
    expect(new Set(keys).size).toBe(3);
    const moved = widgetKeys([workload, flow, flow]);
    expect(moved[0]).toBe(keys[1]);
  });
});

describe('who sees and changes a dashboard', () => {
  test('a private one is its maker’s alone; a shared one everyone’s to see', () => {
    expect(maySeeDashboard('u1', { ownerId: 'u1', shared: false })).toBe(true);
    expect(maySeeDashboard('u2', { ownerId: 'u1', shared: false })).toBe(false);
    expect(maySeeDashboard('u2', { ownerId: 'u1', shared: true })).toBe(true);
  });

  test('its maker changes it; an admin a shared one; nobody else', () => {
    const shared = { ownerId: 'u1', shared: true };
    expect(mayChangeDashboard('GUEST', 'u1', shared)).toBe(true);
    expect(mayChangeDashboard('MEMBER', 'u2', shared)).toBe(false);
    expect(mayChangeDashboard('ADMIN', 'u2', shared)).toBe(true);
    expect(mayChangeDashboard('OWNER', 'u2', { ownerId: 'u1', shared: false })).toBe(false);
    // One whose maker has gone is an admin's alone.
    expect(mayChangeDashboard('MEMBER', 'u2', { ownerId: null, shared: true })).toBe(false);
    expect(mayChangeDashboard('ADMIN', 'u2', { ownerId: null, shared: true })).toBe(true);
  });

  test('each role pins the views it sees on Insights', () => {
    expect(widgetKindsFor('GUEST')).toEqual([
      'flow',
      'throughput',
      'cycles',
      'workload',
      'breakdown',
    ]);
    expect(widgetKindsFor('MEMBER')).toContain('triage');
    expect(widgetKindsFor('MEMBER')).not.toContain('health');
    expect(widgetKindsFor('ADMIN')).toEqual([...DASHBOARD_WIDGET_KINDS]);
    expect(STARTER_WIDGETS.every((widget) => mayViewWidget('GUEST', widget.kind))).toBe(true);
  });
});

describe('what the API takes', () => {
  const create = contracts['dashboards.create'].body;
  const update = contracts['dashboards.update'].body;

  test('a name of 1 to 60 characters, trimmed, kept private unless shared', () => {
    expect(create.parse({ name: '  Mornings ' })).toEqual({
      name: 'Mornings',
      shared: false,
      widgets: [],
    });
    expect(create.safeParse({ name: '   ' }).success).toBe(false);
    expect(create.safeParse({ name: 'x'.repeat(61) }).success).toBe(false);
  });

  test(`up to ${DASHBOARD_WIDGETS_MAX} widgets, and a change that changes something`, () => {
    const full = Array.from({ length: DASHBOARD_WIDGETS_MAX }, () => flow);
    expect(create.safeParse({ name: 'x', widgets: full }).success).toBe(true);
    expect(create.safeParse({ name: 'x', widgets: [...full, flow] }).success).toBe(false);
    expect(update.safeParse({}).success).toBe(false);
    expect(update.safeParse({ shared: true }).success).toBe(true);
  });
});

describe('the picker and the page', () => {
  test('a new widget takes only the options its view takes', () => {
    expect(widgetOf(FIRST_CHOICES)).toEqual(flow);
    expect(widgetOf({ ...FIRST_CHOICES, kind: 'workload', projectId: BOARD })).toEqual(workload);
    expect(widgetOf({ ...FIRST_CHOICES, kind: 'triage', projectId: BOARD })).toEqual({
      kind: 'triage',
      options: { projectId: BOARD },
    });
    expect(
      widgetOf({
        kind: 'breakdown',
        projectId: '',
        measure: 'cycle',
        slice: 'board',
        period: '2w',
      }),
    ).toEqual({ kind: 'breakdown', options: { measure: 'cycle', slice: 'board', period: '2w' } });
  });

  test('a widget says which board and which breakdown, in the reader’s language', () => {
    const boards = new Map([[BOARD, 'Web app']]);
    expect(widgetSummary(flow, boards)).toBe('Every board');
    expect(widgetSummary(workload, boards)).toBeNull();
    expect(widgetSummary(breakdown, boards)).toBe('Web app · Finished by person, last 12 weeks');
    expect(widgetSummary({ kind: 'cycles', options: { projectId: OTHER } }, boards)).toBe(
      'A board no longer here',
    );
    expect(widgetSummary(flow, boards, 'es')).toBe('Todos los tableros');
  });

  test('lists yours first, and offers to add only to those you may change that have room', () => {
    const mine = { id: 'a', mine: true, canChange: true, widgets: [] };
    const theirs = { id: 'b', mine: false, canChange: false, widgets: [] };
    const full = {
      id: 'c',
      mine: true,
      canChange: true,
      widgets: Array.from({ length: DASHBOARD_WIDGETS_MAX }, () => flow),
    };
    expect(splitDashboards([theirs, mine])).toEqual({ mine: [mine], shared: [theirs] });
    expect(roomFor([mine, theirs, full], DASHBOARD_WIDGETS_MAX)).toEqual([mine]);
  });
});

describe('the trail', () => {
  test('names a shared dashboard and never a private one', () => {
    expect(describeEvent('dashboard.created', { name: 'Team', shared: true })).toBe(
      'made the dashboard Team',
    );
    expect(describeEvent('dashboard.created', { shared: false, widgets: 2 })).toBe(
      'made a private dashboard',
    );
    expect(describeEvent('dashboard.updated', { shared: false })).toBe(
      'changed a private dashboard',
    );
    expect(describeEvent('dashboard.deleted', { name: 'Team', shared: true }, 'es')).toBe(
      'borró el panel Team',
    );
  });
});
