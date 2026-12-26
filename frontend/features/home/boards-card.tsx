'use client';

import Link from 'next/link';
import { useState } from 'react';
import { TintMark } from '../../components/ui/tint-mark.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { CardLoading, HomeCard, MoreToggle } from './home-card.tsx';
import { WIDGET_TINTS } from './home-widgets.ts';
import type { Overview } from './use-overview.ts';

/** Boards shown before Show more. */
const SHOWN = 6;

type BoardOfMine = Overview['assignedByBoard'][number];

/**
 * Where your open issues are: each board with any, marked in its own
 * tint, how many, and a bar against the busiest, in the workspace's
 * colour. A row opens the board showing only yours.
 */
export function BoardsCard({
  boards,
  total,
  loading,
  myId,
  accentBy,
}: {
  boards: readonly BoardOfMine[];
  total: number;
  loading: boolean;
  myId: string;
  accentBy: ReadonlyMap<string, string>;
}) {
  const [all, setAll] = useState(false);
  const { t, plural } = useT();
  const most = Math.max(1, ...boards.map((board) => board.open));
  const shown = all ? boards : boards.slice(0, SHOWN);
  return (
    <HomeCard
      id="home-boards"
      tint={WIDGET_TINTS.boards}
      title={t('home.yoursByBoard')}
      aside={
        total > 0 ? (
          <span className="text-xs tabular-nums">{plural('home.openCount', total)}</span>
        ) : null
      }
    >
      {loading ? (
        <CardLoading />
      ) : boards.length === 0 ? (
        <p className="text-sm leading-relaxed text-faint">{t('home.noBoards')}</p>
      ) : (
        <>
          {/* Rows reach out by their own padding, so their words share the card's edge. */}
          <ul className="-mx-3 space-y-1">
            {shown.map((board) => (
              <li key={board.projectId}>
                <BoardRow
                  board={board}
                  share={board.open / most}
                  href={boardHref(board.workspaceId, board.projectId, {
                    filter: { assigneeId: myId },
                  })}
                  accent={accentBy.get(board.workspaceId)}
                />
              </li>
            ))}
          </ul>
          {boards.length > SHOWN ? (
            <MoreToggle
              open={all}
              more={boards.length - SHOWN}
              onToggle={() => setAll((was) => !was)}
            />
          ) : null}
        </>
      )}
    </HomeCard>
  );
}

function BoardRow({
  board,
  share,
  href,
  accent,
}: {
  board: BoardOfMine;
  /** Its count against the busiest board's, 0 to 1. */
  share: number;
  href: string;
  accent: string | undefined;
}) {
  const { plural } = useT();
  const colour = accent ? `rgb(${accent})` : undefined;
  return (
    <Link
      href={href}
      className="group block rounded-lg px-3 py-2.5 transition-colors hover:bg-content/5 focus-visible:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      <span className="flex min-w-0 items-center gap-2">
        <TintMark id={board.projectId} name={board.name} size="xs" />
        <span className="min-w-0 truncate text-sm text-content">{board.name}</span>
        <span className="shrink-0 font-mono text-xs text-faint">{board.key}</span>
        <span className="ml-auto shrink-0 text-sm font-medium tabular-nums text-content">
          {board.open}
          <span className="sr-only"> {plural('home.openOfYours', board.open)}</span>
        </span>
      </span>
      <span className="mt-1.5 flex items-center gap-3">
        <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
          <span
            className="block h-full rounded-full bg-accent opacity-80 transition-opacity group-hover:opacity-100"
            style={{ width: `${Math.max(6, share * 100)}%`, backgroundColor: colour }}
          />
        </span>
        <span className="w-28 shrink-0 truncate text-right text-xs text-muted sm:w-32">
          {board.workspaceName}
        </span>
      </span>
    </Link>
  );
}
