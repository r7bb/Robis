'use client';

import type { Avatar as AvatarRef, BoardFieldLike } from '@robis/shared';
import type { LocalIssue } from '@robis/sync';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { Cycle } from '../cycles/use-cycles.ts';
import { IssueGraph } from '../graph/issue-graph.tsx';
import { BoardTable } from './board-table.tsx';
import { BoardTimeline } from './board-timeline.tsx';
import { DoneFoldBelowTable } from './done-fold-button.tsx';
import type { Progress } from './sub-issue-progress.ts';
import type { useBoardView } from './use-board-view.ts';
import type { DoneFoldState } from './use-done-fold.ts';

/**
 * The board as a table, on a timeline or as a graph, in place of its
 * columns: the same issues, as filtered, opened in the same peek (the
 * graph draws the board's linked issues whatever the filter, as a chain
 * cut by a filter would mislead). Nothing is drawn until the board has
 * been read from the device, and nothing when it is empty, where the
 * board's own empty view says so.
 */
export function OtherView({
  workspaceId,
  projectId,
  views,
  ready,
  cycles,
  avatars,
  peeked,
  onOpen,
  onTitleClick,
  onRowKey,
  selecting,
  isSelected,
  onSelect,
  doneFold,
  progress,
  fields,
  names,
}: {
  workspaceId: string;
  projectId: string;
  views: ReturnType<typeof useBoardView>;
  ready: boolean;
  cycles: readonly Cycle[];
  avatars: ReadonlyMap<string, AvatarRef>;
  peeked: string | null;
  onOpen: (id: string) => void;
  onTitleClick: (event: MouseEvent, id: string) => void;
  onRowKey: (event: KeyboardEvent<HTMLElement>, issue: LocalIssue) => void;
  selecting: boolean;
  isSelected: (id: string) => boolean;
  onSelect: (id: string) => void;
  /** The table's older done rows, a click away (done-fold.ts); the timeline shows them all. */
  doneFold: DoneFoldState<unknown>;
  /** Each parent's sub-issues on this board, done of all, as the cards show them. */
  progress: ReadonlyMap<string, Progress>;
  /** The board's own fields, a table column each. */
  fields: readonly BoardFieldLike[];
  /** Members' names, for a person field's cells. */
  names: ReadonlyMap<string, string>;
}) {
  if (!ready) return null;
  if (views.view === 'graph') {
    // Its own answer from the server: links reach issues on other boards.
    // Keyed, so Show in graph on another issue starts again centred on it.
    return (
      <IssueGraph
        key={views.graphFocus ?? ''}
        workspaceId={workspaceId}
        projectId={projectId}
        focusId={views.graphFocus}
        onOpen={onTitleClick}
      />
    );
  }
  if (views.view === 'table') {
    return (
      <>
        <BoardTable
          workspaceId={workspaceId}
          rows={views.rows}
          groups={views.tableGroups}
          folded={views.foldedGroups}
          onFold={views.toggleGroup}
          hidden={views.hiddenColumns}
          onColumn={views.toggleColumn}
          sort={views.tableSort}
          onSort={views.setTableSort}
          group={views.tableGroup}
          onGroup={views.setTableGroup}
          nested={views.tableNested}
          onNested={views.setTableNested}
          nest={views.nest}
          cycleNames={views.cycleNames}
          avatars={avatars}
          peeked={peeked}
          onRowKey={onRowKey}
          onTitleClick={onTitleClick}
          onOpen={onOpen}
          selecting={selecting}
          isSelected={isSelected}
          onSelect={onSelect}
          fields={fields}
          progress={progress}
          names={names}
        />
        <DoneFoldBelowTable fold={doneFold} />
      </>
    );
  }
  // The timeline waits for the device's day, which the server cannot know.
  if (!views.span || !views.timeline || !views.today) return null;
  return (
    <BoardTimeline
      workspaceId={workspaceId}
      span={views.span}
      today={views.today}
      rows={views.timeline.rows}
      undated={views.timeline.undated}
      cycles={cycles}
      group={views.group}
      onGroup={views.setGroup}
      avatars={avatars}
      peeked={peeked}
      onOpen={onTitleClick}
    />
  );
}
