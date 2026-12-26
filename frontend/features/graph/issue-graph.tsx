'use client';

import { WarningIcon } from '@phosphor-icons/react';
import { contracts, type GraphLink, isClosed } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type MouseEvent, type ReactNode, useMemo, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { GraphCanvas } from './graph-canvas.tsx';
import { layOutGraph } from './graph-layout.ts';
import type { GraphIssue, NodeLook } from './graph-node.tsx';
import { blockedIds, chainAround, longestOpenChain } from './graph-paths.ts';

/** The board's graph in the cache; a link made or an issue moved anywhere makes it stale. */
const graphKey = (workspaceId: string, projectId: string) =>
  ['project-graph', workspaceId, projectId] as const;

const NOTHING = new Set<string>();
const NO_ISSUES: GraphIssue[] = [];
const NO_LINKS: GraphLink[] = [];

const TOGGLE =
  'inline-flex min-h-11 items-center rounded-full border px-3 text-xs transition-colors duration-[var(--micro)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 sm:min-h-8';
const toggleClass = (on: boolean) =>
  `${TOGGLE} ${on ? 'border-accent/60 bg-accent/10 text-content' : 'border-line bg-raised text-muted hover:text-content'}`;

/**
 * A board as a graph of what waits on what: its issues that wait on
 * another or hold one up, and those on other boards they are linked to,
 * with arrows from what is waited on to what waits. Narrowed to unfinished
 * work, faded down to the chain of one issue (the one in focus, or the one
 * the address names), and its longest chain of unfinished work lit, each a
 * press away. A click opens the issue in the peek, as on the board.
 */
export function IssueGraph({
  workspaceId,
  projectId,
  focusId,
  onOpen,
}: {
  workspaceId: string;
  projectId: string;
  /** The issue to open centred on and focused, from the address. */
  focusId: string | null;
  onOpen: (event: MouseEvent, id: string) => void;
}) {
  const { t } = useT();
  const graph = useQuery({
    queryKey: graphKey(workspaceId, projectId),
    queryFn: () => call(contracts['projects.graph'], { params: { workspaceId, projectId } }),
    staleTime: 30_000,
  });
  const [openOnly, setOpenOnly] = useState(false);
  const [focusing, setFocusing] = useState(focusId !== null);
  const [showChain, setShowChain] = useState(false);
  const [selected, setSelected] = useState<string | null>(focusId);

  const all = graph.data?.issues ?? NO_ISSUES;
  const links = graph.data?.links ?? NO_LINKS;
  const shown = useMemo(
    () => (openOnly ? all.filter((issue) => !isClosed(issue.status)) : all),
    [all, openOnly],
  );
  const layout = useMemo(
    () =>
      layOutGraph(
        shown.map((issue) => issue.id),
        links,
      ),
    [shown, links],
  );
  const byId = useMemo(
    () => new Map<string, GraphIssue>(all.map((issue) => [issue.id, issue])),
    [all],
  );
  const blocked = useMemo(() => blockedIds(all, links), [all, links]);
  const chain = useMemo(() => longestOpenChain(all, links), [all, links]);
  const picked = selected !== null && byId.has(selected) ? selected : null;
  const lit = useMemo(
    () => (focusing && picked ? chainAround(layout.links, picked) : null),
    [focusing, picked, layout.links],
  );

  if (graph.isPending) return <Note>{t('graph.loading')}</Note>;
  if (graph.isError) return <Note alert>{t('graph.failed')}</Note>;
  if (all.length === 0) return <Note>{t('graph.empty')}</Note>;

  const looks = (id: string): NodeLook => ({
    blocked: blocked.has(id),
    critical: showChain && chain.ids.includes(id),
    dimmed: lit !== null && !lit.has(id),
    selected: id === picked,
  });
  const missing = focusId !== null && !byId.has(focusId);

  return (
    <section aria-label={t('graph.label')} className="mt-3 space-y-2">
      <GraphTools
        openOnly={openOnly}
        onOpenOnly={setOpenOnly}
        focusing={focusing}
        onFocusing={setFocusing}
        showChain={showChain}
        onShowChain={setShowChain}
        chainLength={chain.ids.length}
        picked={picked !== null}
      />
      {graph.data?.capped ? (
        <p className="flex items-start gap-1.5 text-xs text-muted">
          <WarningIcon
            size={13}
            aria-hidden="true"
            className="mt-px shrink-0 text-tint-amber-name"
          />
          <span>{t('graph.capped', { shown: all.length, total: graph.data.total })}</span>
        </p>
      ) : null}
      {missing ? <p className="text-xs text-muted">{t('graph.notLinked')}</p> : null}
      {shown.length === 0 ? (
        <Note>{t('graph.allDone')}</Note>
      ) : (
        <GraphCanvas
          workspaceId={workspaceId}
          layout={layout}
          issues={byId}
          looks={looks}
          critical={showChain ? chain.links : NOTHING}
          lit={lit}
          centreId={focusId}
          placeKey={`${openOnly}`}
          onOpen={onOpen}
          onSelect={setSelected}
        />
      )}
      <Legend />
    </section>
  );
}

/**
 * The graph's three switches, each pressed or not, with a line beside them
 * saying how long the longest chain is, or that focus waits for a pick.
 */
function GraphTools({
  openOnly,
  onOpenOnly,
  focusing,
  onFocusing,
  showChain,
  onShowChain,
  chainLength,
  picked,
}: {
  openOnly: boolean;
  onOpenOnly: (on: boolean) => void;
  focusing: boolean;
  onFocusing: (on: boolean) => void;
  showChain: boolean;
  onShowChain: (on: boolean) => void;
  /** Issues on the longest chain of unfinished work; 0 with none. */
  chainLength: number;
  /** Whether an issue is picked for focus. */
  picked: boolean;
}) {
  const { t, plural } = useT();
  const said =
    showChain && chainLength > 0
      ? plural('graph.chainSaid', chainLength, { count: chainLength })
      : focusing && !picked
        ? t('graph.pickOne')
        : null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={openOnly}
        onClick={() => onOpenOnly(!openOnly)}
        className={toggleClass(openOnly)}
      >
        {t('graph.openOnly')}
      </button>
      <button
        type="button"
        aria-pressed={focusing}
        onClick={() => onFocusing(!focusing)}
        className={toggleClass(focusing)}
      >
        {t('graph.focus')}
      </button>
      <button
        type="button"
        aria-pressed={showChain}
        disabled={chainLength === 0}
        onClick={() => onShowChain(!showChain)}
        className={toggleClass(showChain)}
      >
        {t('graph.longest')}
      </button>
      <p aria-live="polite" className="min-w-0 text-xs text-muted">
        {said}
      </p>
    </div>
  );
}

/** What the marks mean, in a line under the graph. */
function Legend() {
  const { t } = useT();
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      <li>{t('graph.legendArrow')}</li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-3 w-[3px] rounded-full bg-rose-400" />
        {t('graph.legendWaiting')}
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-3 w-5 rounded border border-dashed border-muted" />
        {t('graph.legendElsewhere')}
      </li>
      <li className="flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="h-3 w-5 rounded border border-line bg-raised opacity-60"
        />
        {t('graph.legendDone')}
      </li>
      <li className="[@media(pointer:coarse)]:hidden">{t('graph.legendKeys')}</li>
    </ul>
  );
}

function Note({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  return (
    <p role={alert ? 'alert' : undefined} className="mt-6 max-w-prose text-sm text-muted">
      {children}
    </p>
  );
}
