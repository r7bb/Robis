'use client';

import {
  contracts,
  HILL_MAX,
  HILL_MIN,
  HILL_TOP,
  type HillBox,
  type HillSubjectKind,
  hillPath,
  hillPoint,
  positionAt,
  type ResponseOf,
  steppedPosition,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ago } from '../../lib/time.ts';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { changeLine, phaseKey, showsGhost } from './hill-words.ts';

type Hill = ResponseOf<(typeof contracts)['hillCharts.get']>;
type Subject = Hill['subjects'][number];

/** Made stale by a dot moved, a milestone changed or the board's issues (`realtime-events.ts`). */
const hillKey = (workspaceId: string, projectId: string) =>
  ['hill', workspaceId, projectId] as const;

/** The drawing's own units: it scales to the width it is given. */
const BOX: HillBox = { width: 640, height: 200, padX: 28, padY: 34 };
/** A key held down saves once it is let go of for this long. */
const KEY_SAVE_MS = 600;
/** The most moves listed under the chart. */
const HISTORY_SHOWN = 8;
const DOT_RADIUS = 9;
/** A finger needs more than the dot to catch it. */
const HIT_RADIUS = 22;

/**
 * The board's hill chart, opened from Hill among its actions: each
 * milestone (or, with none, each open parent issue) as a numbered dot,
 * dragged or moved with the arrow keys along the hill. Uphill is figuring
 * it out, downhill making it happen. A faint ring shows where a dot was a
 * week ago; the list under it names each dot and how it moved, and the
 * latest moves follow.
 */
export function HillChart({
  workspaceId,
  projectId,
  canEdit,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  projectId: string;
  /** May move the dots: whoever may edit the board's issues. */
  canEdit: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useT();
  const hill = useQuery({
    queryKey: hillKey(workspaceId, projectId),
    queryFn: () => call(contracts['hillCharts.get'], { params: { workspaceId, projectId } }),
    enabled: open,
  });
  if (!open) return null;
  const data = hill.data;

  return (
    <section
      aria-label={t('hill.label')}
      className="mt-1 mb-2 space-y-3 rounded-xl border border-line bg-raised p-3 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-sm font-medium text-content">{t('hill.title')}</h2>
        <span className="ml-auto">
          <button type="button" onClick={() => onOpenChange(false)} className={TOOL_BUTTON}>
            {t('hill.hide')}
          </button>
        </span>
      </div>
      {!data ? (
        <p className="text-xs text-faint">
          {hill.isError ? t('hill.notLoaded') : t('hill.loading')}
        </p>
      ) : data.subjects.length === 0 ? (
        <p className="text-xs text-muted">{t('hill.empty')}</p>
      ) : (
        <HillBody workspaceId={workspaceId} projectId={projectId} hill={data} canEdit={canEdit} />
      )}
    </section>
  );
}

function HillBody({
  workspaceId,
  projectId,
  hill,
  canEdit,
}: {
  workspaceId: string;
  projectId: string;
  hill: Hill;
  canEdit: boolean;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const move = useMutation({
    mutationFn: (to: { kind: HillSubjectKind; subjectId: string; position: number }) =>
      call(contracts['hillCharts.move'], { params: { workspaceId, projectId }, body: to }),
    onSuccess: (answer) => queryClient.setQueryData(hillKey(workspaceId, projectId), answer),
  });
  const save = (subject: Subject, position: number) =>
    move.mutateAsync({ kind: subject.kind, subjectId: subject.id, position });
  const numbered = hill.subjects.map((subject, at) => ({ subject, number: at + 1 }));
  const placed = numbered.filter(({ subject }) => subject.position !== null);

  return (
    <>
      <p className="text-xs text-muted">
        {t(hill.kind === 'milestone' ? 'hill.explainMilestones' : 'hill.explainIssues')}
        {canEdit ? ` ${t('hill.keys')}` : ''}
      </p>
      <HillDrawing dots={placed} canEdit={canEdit} onMove={save} />
      {move.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('hill.notSaved')}
        </p>
      ) : null}
      <ol className="divide-y divide-line">
        {numbered.map(({ subject, number }) => (
          <SubjectRow
            key={subject.id}
            subject={subject}
            number={number}
            canEdit={canEdit}
            onPlace={() => save(subject, HILL_MIN).catch(() => undefined)}
            placing={move.isPending}
          />
        ))}
      </ol>
      <History history={hill.history} />
    </>
  );
}

/** The hill, its top marked, and the dots on it, each dragged or moved by key. */
function HillDrawing({
  dots,
  canEdit,
  onMove,
}: {
  dots: { subject: Subject; number: number }[];
  canEdit: boolean;
  onMove: (subject: Subject, position: number) => Promise<unknown>;
}) {
  const { t } = useT();
  const top = hillPoint(HILL_TOP, BOX);
  const base = BOX.height - BOX.padY;
  return (
    <div>
      <svg
        viewBox={`0 0 ${BOX.width} ${BOX.height}`}
        className="block h-auto w-full touch-pan-y select-none"
      >
        <title>{t('hill.title')}</title>
        <line
          x1={BOX.padX}
          x2={BOX.width - BOX.padX}
          y1={base}
          y2={base}
          className="stroke-line"
          strokeWidth={1}
        />
        <line
          x1={top.x}
          x2={top.x}
          y1={top.y}
          y2={base}
          className="stroke-faint"
          strokeWidth={1}
          strokeDasharray="3 4"
        />
        <path d={hillPath(BOX)} className="fill-none stroke-muted" strokeWidth={2} />
        {dots.map(({ subject, number }) => (
          <Dot
            key={subject.id}
            subject={subject}
            number={number}
            canEdit={canEdit}
            onMove={onMove}
          />
        ))}
      </svg>
      <div
        className="flex justify-between gap-3 px-1 text-[0.6875rem] text-faint"
        aria-hidden="true"
      >
        <span>{t('hill.uphill')}</span>
        <span>{t('hill.downhill')}</span>
      </div>
    </div>
  );
}

/** Where a pointer is across the drawing, in its own units. */
function pointerX(event: PointerEvent<SVGGElement>): number {
  const svg = event.currentTarget.ownerSVGElement;
  if (!svg) return 0;
  const rect = svg.getBoundingClientRect();
  return rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * BOX.width : 0;
}

/**
 * One dot: a slider for whoever may move it (drag, or arrow keys a step,
 * saved once the keys rest), a picture with its words for anyone else.
 * Where it stood a week ago shows as a faint ring when that was elsewhere.
 */
function Dot({
  subject,
  number,
  canEdit,
  onMove,
}: {
  subject: Subject;
  number: number;
  canEdit: boolean;
  onMove: (subject: Subject, position: number) => Promise<unknown>;
}) {
  const { t } = useT();
  const saved = subject.position ?? HILL_MIN;
  // Which answer from the server the dot was held against: a newer one (a
  // move saved, or made elsewhere) takes over from what was held.
  const answer = `${subject.position}:${String(subject.movedAt)}`;
  // Where it shows while dragged or stepped, before the move is saved.
  const [hold, setHold] = useState<{ position: number; over: string } | null>(null);
  const setHeld = (to: number | null) =>
    setHold(to === null ? null : { position: to, over: answer });
  const [dragging, setDragging] = useState(false);
  const keyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(keyTimer.current ?? undefined), []);

  const position = hold && hold.over === answer ? hold.position : saved;
  const point = hillPoint(position, BOX);
  const ghost = showsGhost(subject.weekAgo, subject.position) ? subject.weekAgo : null;
  const ghostPoint = ghost === null ? null : hillPoint(ghost, BOX);
  const words = t('hill.position', { position, phase: t(phaseKey(position)) });

  // Saved, the server's answer takes over; refused, the dot goes back.
  function finish(to: number) {
    if (to === saved) setHeld(null);
    else onMove(subject, to).catch(() => setHeld(null));
  }

  function onKeyDown(event: KeyboardEvent<SVGGElement>) {
    const to = steppedPosition(position, event.key);
    if (to === null) return;
    event.preventDefault();
    setHeld(to);
    clearTimeout(keyTimer.current ?? undefined);
    keyTimer.current = setTimeout(() => finish(to), KEY_SAVE_MS);
  }

  const slider = canEdit
    ? {
        role: 'slider',
        tabIndex: 0,
        'aria-label': subject.key ? `${subject.key} ${subject.name}` : subject.name,
        'aria-valuemin': HILL_MIN,
        'aria-valuemax': HILL_MAX,
        'aria-valuenow': position,
        'aria-valuetext': words,
        onKeyDown,
        onPointerDown: (event: PointerEvent<SVGGElement>) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          setHeld(positionAt(pointerX(event), BOX));
        },
        onPointerMove: (event: PointerEvent<SVGGElement>) => {
          if (dragging) setHeld(positionAt(pointerX(event), BOX));
        },
        onPointerUp: (event: PointerEvent<SVGGElement>) => {
          if (!dragging) return;
          setDragging(false);
          finish(positionAt(pointerX(event), BOX));
        },
        onPointerCancel: () => {
          setDragging(false);
          setHeld(null);
        },
      }
    : { role: 'img', 'aria-label': t('hill.dotLabel', { name: subject.name, words }) };

  return (
    <>
      {ghostPoint ? (
        <circle
          cx={ghostPoint.x}
          cy={ghostPoint.y}
          r={DOT_RADIUS - 2}
          className="fill-none stroke-faint"
          strokeWidth={1.5}
          strokeDasharray="2 2"
        >
          <title>{t('hill.ghostLabel')}</title>
        </circle>
      ) : null}
      <g
        {...slider}
        style={{ transform: `translate(${point.x}px, ${point.y}px)` }}
        className={`group outline-none ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''} ${
          dragging ? '' : 'motion-safe:transition-transform motion-safe:duration-200'
        }`}
      >
        {canEdit ? <circle r={HIT_RADIUS} className="fill-transparent" /> : null}
        <circle
          r={DOT_RADIUS + 4}
          className="fill-none stroke-accent opacity-0 group-focus-visible:opacity-100"
          strokeWidth={2}
        />
        <circle r={DOT_RADIUS} className="fill-accent stroke-surface" strokeWidth={2} />
        <text
          y={-DOT_RADIUS - 6}
          textAnchor="middle"
          className="fill-muted text-[0.8125rem] font-medium tabular-nums"
        >
          {number}
        </text>
      </g>
    </>
  );
}

/** A dot by number and name, where it stands and how it moved since last week. */
function SubjectRow({
  subject,
  number,
  canEdit,
  onPlace,
  placing,
}: {
  subject: Subject;
  number: number;
  canEdit: boolean;
  onPlace: () => void;
  placing: boolean;
}) {
  const { t } = useT();
  const change = changeLine(subject.weekAgo, subject.position);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-xs">
      <span className="w-4 shrink-0 text-right tabular-nums text-faint">{number}</span>
      <span className="min-w-0 flex-1 truncate text-content">
        {subject.key ? <span className="mr-1.5 font-mono text-faint">{subject.key}</span> : null}
        {subject.name}
      </span>
      {subject.position === null ? (
        <span className="flex items-center gap-2">
          <span className="text-faint">{t('hill.notPlaced')}</span>
          {canEdit ? (
            <button
              type="button"
              onClick={onPlace}
              disabled={placing}
              aria-label={t('hill.placeNamed', { name: subject.name })}
              className={TOOL_BUTTON}
            >
              {t('hill.place')}
            </button>
          ) : null}
        </span>
      ) : (
        <span className="flex flex-wrap items-center gap-x-2 text-muted">
          <span className="tabular-nums">
            {t('hill.position', {
              position: subject.position,
              phase: t(phaseKey(subject.position)),
            })}
          </span>
          {change ? <span className="text-faint">{t(change.key, { by: change.by })}</span> : null}
        </span>
      )}
    </li>
  );
}

/** The latest moves, newest first: who moved what, where to, and when. */
function History({ history }: { history: Hill['history'] }) {
  const { t } = useT();
  return (
    <div>
      <h3 className="text-xs font-medium text-content">{t('hill.history')}</h3>
      {history.length === 0 ? (
        <p className="mt-1 text-xs text-faint">{t('hill.noHistory')}</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {history.slice(0, HISTORY_SHOWN).map((entry) => (
            <li
              key={`${entry.subjectId}:${String(entry.movedAt)}`}
              className="flex flex-wrap gap-x-2 text-xs text-muted"
            >
              <span>
                {t('hill.historyLine', {
                  who: entry.movedByName ?? t('hill.someone'),
                  name: entry.name,
                  position: entry.position,
                })}
              </span>
              <span className="text-faint">{ago(entry.movedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
