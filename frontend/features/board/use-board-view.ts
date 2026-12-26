'use client';

import type { LocalIssue } from '@robis/sync';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { GRAPH_FOCUS_PARAM } from '../../lib/links.ts';
import { useToday } from '../../lib/use-today.ts';
import type { Cycle } from '../cycles/use-cycles.ts';
import { type BoardView, switchView, viewFromParams, withParams } from './board-view.ts';
import { openRows, useFoldedGroups } from './folded-groups.ts';
import { useHiddenColumns } from './table-columns.ts';
import { groupRows, type TableGroup, tableGroupFromParams } from './table-group.ts';
import {
  sortRows,
  type TableColumn,
  type TableSort,
  tableSortFromParams,
  tableSortParams,
} from './table-sort.ts';
import {
  groupFromParams,
  ISSUE_DAYS,
  layOutTimeline,
  type TimelineGroup,
  timelineSpan,
} from './timeline-layout.ts';

/**
 * The board's view (board, table or timeline) and each view's settings, as
 * the address has them, with what the chosen view draws: the table's rows
 * in order (and in groups, when asked, some folded), or the timeline laid out. `issues`
 * are the board's as filtered, in its own order. `order` is every issue as the view shows it, top to
 * bottom, for J and K to step through; null on the board, which has columns.
 */
export function useBoardView(
  projectId: string,
  issues: readonly LocalIssue[],
  cycles: readonly Cycle[],
  /** The issue in the peek, which J and K step on from even in a folded group. */
  peeked: string | null,
) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = viewFromParams(params);
  const tableSort = tableSortFromParams(params);
  const tableGroup = tableGroupFromParams(params);
  const group = groupFromParams(params);
  const folds = useFoldedGroups(projectId, tableGroup);
  const columns = useHiddenColumns(projectId);
  // Null until the page is on the device: the server cannot know its day.
  const today = useToday();
  // The groups' headings are words, in the reader's language.
  const { locale } = useT();
  // The estimate column sorts by the board's own scale.
  const scale = useEstimateScale();

  const go = (query: string) =>
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  const setView = (next: BoardView) => go(switchView(window.location.search, next));
  const setTableSort = (next: TableSort) =>
    go(withParams(window.location.search, tableSortParams(next)));
  const setTableGroup = (next: TableGroup | null) =>
    go(withParams(window.location.search, { grouped: next }));
  // Hiding the column the table is sorted by goes back to the board's order,
  // which no hidden header could show or undo.
  const toggleColumn = (column: TableColumn) => {
    if (tableSort?.column === column && !columns.hidden.includes(column)) setTableSort(null);
    columns.toggle(column);
  };
  const setGroup = (next: TimelineGroup) =>
    go(withParams(window.location.search, { group: next === 'assignee' ? null : next }));

  // The cycles come earliest first, so their place is when they run.
  const cycleOrder = new Map(cycles.map((cycle, index) => [cycle.id, index]));
  const cycleNames = new Map(cycles.map((cycle) => [cycle.id, cycle.name]));
  const sorted = view === 'table' ? sortRows(issues, tableSort, cycleOrder, scale) : [];
  // In groups, each group keeps the table's order, and J and K go group by
  // group, past the folded ones.
  const tableGroups =
    tableGroup && sorted.length > 0
      ? groupRows(sorted, tableGroup, { cycleNames, cycleOrder, locale })
      : null;
  const rows = tableGroups ? openRows(tableGroups, folds.folded, peeked) : sorted;
  const span =
    view === 'timeline' && today
      ? timelineSpan(
          today,
          issues.flatMap((issue) => (issue.dueOn ? [issue.dueOn] : [])),
          cycles,
        )
      : null;
  const timeline = span ? layOutTimeline(issues, group, span, ISSUE_DAYS) : null;
  const order = (() => {
    if (view === 'board') return null;
    if (view === 'table') return rows.map((issue) => issue.id);
    // The graph steps by its own keys, along the links (graph-paths.ts).
    if (view === 'graph') return [];
    return [
      ...(timeline?.rows ?? []).flatMap((row) => row.placed.map((item) => item.issue.id)),
      ...(timeline?.undated ?? []).map((issue) => issue.id),
    ];
  })();

  return {
    view,
    setView,
    /** The issue the graph opened centred on, from the address; null for none. */
    graphFocus: view === 'graph' ? params.get(GRAPH_FOCUS_PARAM) : null,
    tableSort,
    setTableSort,
    tableGroup,
    setTableGroup,
    tableGroups,
    foldedGroups: folds.folded,
    toggleGroup: folds.toggle,
    hiddenColumns: columns.hidden,
    toggleColumn,
    cycleNames,
    group,
    setGroup,
    today,
    rows,
    span,
    timeline,
    order,
  };
}
