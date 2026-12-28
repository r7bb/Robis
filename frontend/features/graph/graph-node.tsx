'use client';

import { type IssueStatus, isClosed } from '@robis/shared';
import type { FocusEvent, KeyboardEvent, MouseEvent } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { statusLabel } from '../../lib/status-names.ts';
import { clipTitle, NODE_HEIGHT, NODE_WIDTH, type PlacedNode } from './graph-layout.ts';

/** About as many characters of a title as fit on a card's line. */
const TITLE_CHARS = 28;

export type GraphIssue = {
  id: string;
  key: string;
  title: string;
  status: IssueStatus;
  onBoard: boolean;
};

/** How a card is drawn beside the issue itself. */
export type NodeLook = {
  /** Unfinished, and waiting on something unfinished. */
  blocked: boolean;
  /** On the longest chain of unfinished work, with that chain shown. */
  critical: boolean;
  /** Left out of the chain in focus: faded back. */
  dimmed: boolean;
  /** The issue picked, and focus is on it. */
  selected: boolean;
};

/**
 * One issue on the graph: a card that is a link to the issue, so Tab
 * reaches it, Enter opens it and a click (or a tap) opens it in the peek.
 * Its key and status on top, its title under; a rose bar when it waits,
 * a dashed edge when it is on another board, faded when it is finished.
 */
export function GraphNode({
  workspaceId,
  issue,
  node,
  look,
  register,
  onOpen,
  onSelect,
  onKey,
}: {
  workspaceId: string;
  issue: GraphIssue;
  node: PlacedNode;
  look: NodeLook;
  /** React types an `<a>` as HTML's even inside an SVG; both can take focus. */
  register: (id: string, element: HTMLAnchorElement | null) => void;
  onOpen: (event: MouseEvent, id: string) => void;
  onSelect: (id: string, event: FocusEvent) => void;
  onKey: (event: KeyboardEvent<HTMLAnchorElement>, id: string) => void;
}) {
  const { t, locale } = useT();
  const finished = isClosed(issue.status);
  const status = statusLabel(issue.status, locale);
  const said = [
    `${issue.key} ${issue.title}`,
    status,
    look.blocked ? t('graph.saidWaiting') : null,
    issue.onBoard ? null : t('graph.saidElsewhere'),
    look.critical ? t('graph.saidCritical') : null,
  ]
    .filter(Boolean)
    .join(', ');
  const edge = look.critical
    ? 'stroke-accent'
    : look.selected
      ? 'stroke-accent-soft'
      : 'stroke-line group-hover/node:stroke-muted/60';
  return (
    <a
      ref={(element) => register(issue.id, element)}
      href={issueHref(workspaceId, issue.id)}
      aria-label={said}
      onClick={(event) => onOpen(event, issue.id)}
      onFocus={(event) => onSelect(issue.id, event)}
      onKeyDown={(event) => onKey(event, issue.id)}
      className={`group/node outline-none motion-safe:transition-opacity motion-safe:duration-[var(--micro)] ${
        look.dimmed ? 'opacity-20' : finished ? 'opacity-60' : 'opacity-100'
      }`}
    >
      <title>{said}</title>
      <g transform={`translate(${node.x} ${node.y})`}>
        {look.selected ? (
          <rect
            x={-4}
            y={-4}
            width={NODE_WIDTH + 8}
            height={NODE_HEIGHT + 8}
            rx={14}
            className="fill-none stroke-accent-soft"
            strokeWidth={2}
          />
        ) : null}
        <rect
          width={NODE_WIDTH}
          height={NODE_HEIGHT}
          rx={10}
          className={`fill-raised ${edge}`}
          strokeWidth={look.critical || look.selected ? 2 : 1}
          strokeDasharray={issue.onBoard ? undefined : '5 4'}
        />
        {look.blocked ? (
          <rect
            x={6}
            y={10}
            width={3}
            height={NODE_HEIGHT - 20}
            rx={1.5}
            className="fill-rose-400"
          />
        ) : null}
        <text x={16} y={20} className="fill-faint font-mono text-[0.6875rem]">
          {issue.key}
        </text>
        <text x={NODE_WIDTH - 10} y={20} textAnchor="end" className="fill-muted text-[0.6875rem]">
          {status}
        </text>
        <text
          x={16}
          y={38}
          className={`text-[0.8125rem] font-medium ${finished ? 'fill-muted line-through' : 'fill-content'}`}
        >
          {clipTitle(issue.title, TITLE_CHARS)}
        </text>
      </g>
    </a>
  );
}
