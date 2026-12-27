import type { HomeWidget } from '@robis/shared';
import type { ReactNode } from 'react';
import { BoardsCard } from './boards-card.tsx';
import { CatchUpCard } from './catch-up-card.tsx';
import { DecisionsCard } from './decisions-card.tsx';
import { MeetingsCard } from './meetings-card.tsx';
import { MentionsCard } from './mentions-card.tsx';
import { NeedsYou } from './needs-you.tsx';
import type { Overview } from './use-overview.ts';
import { YourDay } from './your-day.tsx';

/**
 * Every card Today can show, ready to place: the home picks the ones this
 * person chose, in their order. A card not placed is never rendered, so it
 * asks for nothing.
 */
export function todayCards({
  myId,
  overview,
  loading,
  accentBy,
  workspaceNames,
}: {
  myId: string;
  overview: Overview | undefined;
  loading: boolean;
  accentBy: ReadonlyMap<string, string>;
  workspaceNames: ReadonlyMap<string, string>;
}): Record<HomeWidget, ReactNode> {
  const assigned = overview?.assigned ?? [];
  const total = overview?.assignedTotal ?? 0;
  return {
    'catch-up': <CatchUpCard userId={myId || undefined} workspaceNames={workspaceNames} />,
    assigned: (
      <NeedsYou
        issues={assigned}
        total={total}
        loading={loading}
        accentBy={accentBy}
        signedIn={Boolean(myId)}
      />
    ),
    'your-day': <YourDay issues={assigned} loading={loading} accentBy={accentBy} />,
    mentions: <MentionsCard />,
    meetings: <MeetingsCard />,
    decisions: <DecisionsCard />,
    boards: (
      <BoardsCard
        boards={overview?.assignedByBoard ?? []}
        total={total}
        loading={loading}
        myId={myId}
        accentBy={accentBy}
      />
    ),
  };
}
