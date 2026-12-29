'use client';

import { boardColumns, columnKeyOf, contracts, type IssueStatus } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TintMark } from '../../components/ui/tint-mark.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { useMemberAvatars, useMemberNames } from '../../lib/use-member-avatars.ts';
import { useOfflineBoard } from '../../lib/use-offline-board.ts';
import { useBoardStates } from '../board/use-board-states.ts';
import { RewindBanner } from './rewind-banner.tsx';
import { compareWithNow, rewindParam, type Span, withRewindAt } from './rewind-model.ts';
import { REWIND_HANDLE, RewindTimeline } from './rewind-timeline.tsx';
import { RewoundBoard } from './rewound-board.tsx';
import { useRewindBoard, useRewindChanges } from './use-rewind.ts';

/** With no days to read, the timeline spans the month before the moment. */
const FALLBACK_SPAN_MS = 30 * 86_400_000;
/** How many frames to wait for the board to come back before giving up on focusing it. */
const FOCUS_FRAMES = 120;

/** Set by the board's Rewind entry, so the timeline takes focus as it opens (not on a pasted link). */
let openedFromMenu = false;

/**
 * Open Rewind on this board at now, its handle taking focus: the moment goes
 * in the address, the rest of it (the view, its filters) kept for Back to now.
 */
export function useOpenRewind() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return useCallback(() => {
    openedFromMenu = true;
    router.replace(`${pathname}?${withRewindAt(params.toString(), new Date())}`, { scroll: false });
  }, [router, pathname, params]);
}

/** Focus what `find` finds once it is on the page, trying a frame at a time for a while. */
function focusWhenShown(find: () => HTMLElement | null, frames = FOCUS_FRAMES) {
  const found = find();
  if (found) {
    found.focus({ preventScroll: true });
    return;
  }
  if (frames > 0) requestAnimationFrame(() => focusWhenShown(find, frames - 1));
}

/** The handle on a wide screen, the date and time on a phone: whichever is shown. */
const timelineControl = () =>
  [...document.querySelectorAll<HTMLElement>(`[${REWIND_HANDLE}], input[name="rewind-at"]`)].find(
    (el) => el.getClientRects().length > 0,
  ) ?? null;

/** The board's More button, once the live board is back. */
const boardActions = () =>
  document.querySelector<HTMLElement>('[data-board-actions] button[aria-haspopup="menu"]');

/**
 * A board rewound to a past moment (R5): the board's name, the timeline,
 * the banner, and the board as the record has it, read only and a shade
 * tinted, so it is never taken for the board now. The moment lives in the
 * address (`?at=`), so a rewound board is a link; Back to now takes it out,
 * the rest of the address (the view, its filters) kept for the board.
 */
export function RewindView({
  workspaceId,
  projectId,
  at,
}: {
  workspaceId: string;
  projectId: string;
  at: Date;
}) {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [opened] = useState(() => Date.now());
  const [compare, setCompare] = useState(false);
  const names = useMemberNames();
  const avatars = useMemberAvatars();
  const now = useOfflineBoard(workspaceId, projectId);

  const rewound = useRewindBoard(workspaceId, projectId, rewindParam(at));
  const changes = useRewindChanges(workspaceId, projectId);
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const labelsQuery = useQuery({
    queryKey: ['labels', workspaceId],
    queryFn: () => call(contracts['labels.list'], { params: { workspaceId } }),
  });
  const labels = useMemo(
    () => new Map((labelsQuery.data?.labels ?? []).map((label) => [label.id, label.name])),
    [labelsQuery.data],
  );
  const project = projects.data?.projects.find((p) => p.id === projectId);
  const name = project?.name ?? t('board.thisBoard');
  usePageTitle(project?.name, t('rewind.region'));

  const go = useCallback(
    (next: Date | null) => {
      const query = withRewindAt(params.toString(), next);
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  const onMove = useCallback((next: number) => go(new Date(next)), [go]);
  const back = () => {
    go(null);
    focusWhenShown(() => (document.querySelector('[data-rewind-banner]') ? null : boardActions()));
  };

  useEffect(() => {
    if (!openedFromMenu) return;
    openedFromMenu = false;
    focusWhenShown(timelineControl);
  }, []);

  const span = useMemo<Span>(() => {
    const moment = at.getTime();
    const data = changes.data;
    const from = data ? new Date(data.from).getTime() : Math.min(moment, opened - FALLBACK_SPAN_MS);
    const to = Math.max(data ? new Date(data.to).getTime() : opened, opened);
    return { from: Math.min(from, moment), to: Math.max(to, moment) };
  }, [at, changes.data, opened]);

  const states = useBoardStates(workspaceId, projectId).states;
  const columns = useMemo(() => boardColumns(states), [states]);
  const keyOf = useCallback(
    (card: { status: IssueStatus; stateId?: string | null }) => columnKeyOf(card, columns),
    [columns],
  );
  const cards = rewound.data?.issues ?? [];
  const nowCards = now.issues;
  const diff = useMemo(
    () => (compare && rewound.data ? compareWithNow(rewound.data.issues, nowCards, keyOf) : null),
    [compare, rewound.data, nowCards, keyOf],
  );
  const moved = diff ? [...diff.marks.values()].filter((mark) => mark.kind === 'moved').length : 0;
  const compareSaid = diff
    ? t('rewind.compareSaid', {
        added: diff.added.length,
        moved,
        removed: diff.marks.size - moved,
      })
    : null;

  return (
    <div
      data-rewound=""
      className="relative min-h-full bg-content/[0.035] px-4 py-4 sm:px-6 sm:py-5"
    >
      <section aria-label={t('rewind.region')}>
        <div className="flex min-w-0 items-center gap-2.5">
          <TintMark id={projectId} name={project?.name} />
          <h1 className="min-w-0 truncate text-lg font-medium tracking-tight text-content">
            {name}
          </h1>
        </div>
        <RewindTimeline
          at={at.getTime()}
          span={span}
          days={changes.data?.days ?? []}
          onMove={onMove}
        />
        {changes.isError ? (
          <p className="mt-1 text-xs text-muted">{t('rewind.changesFailed')}</p>
        ) : null}
        {rewound.data ? (
          <RewindBanner
            rewound={rewound.data}
            compare={compare}
            onCompare={() => setCompare((was) => !was)}
            compareSaid={compareSaid}
            onBack={back}
          />
        ) : (
          <BannerStandIn failed={rewound.isError} onBack={back} />
        )}
      </section>
      <div aria-busy={rewound.isFetching}>
        <RewoundBoard
          workspaceId={workspaceId}
          columns={columns}
          keyOf={keyOf}
          cards={cards}
          now={nowCards}
          diff={diff}
          names={names}
          avatars={avatars}
          labels={labels}
        />
      </div>
    </div>
  );
}

/** Before the first moment is read, or when it could not be: a line saying so, and Back to now. */
function BannerStandIn({ failed, onBack }: { failed: boolean; onBack: () => void }) {
  const { t } = useT();
  return (
    <div
      data-rewind-banner=""
      className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-raised px-3 py-2.5 shadow-card"
    >
      <p role={failed ? 'alert' : undefined} className="flex-1 text-sm text-muted">
        {failed ? t('rewind.failed') : t('rewind.loading')}
      </p>
      <button
        type="button"
        data-rewind-back=""
        onClick={onBack}
        className="inline-flex min-h-11 items-center rounded-full bg-accent px-3 text-sm font-medium text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-8 sm:text-xs"
      >
        {t('rewind.backToNow')}
      </button>
    </div>
  );
}
