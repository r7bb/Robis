'use client';

import { type BlockSpan, firstClash } from '@robis/shared';
import { type DragEvent, useEffect, useRef, useState } from 'react';
import { formatClock } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { HourWindow } from '../calendar/hour-window.ts';
import { type BlockActions, type BlockDrag, PlanBlockCard } from './plan-block.tsx';
import { type DayMark, dropSpan, movedSpan, placeInWindow } from './plan-model.ts';
import { type PlanBlock, spanOfBlock } from './use-plan.ts';

/**
 * A day of the plan: its hours, greyed when it is a day off or you are
 * away, the line for now, your blocks, and where a drag would land, drawn
 * as it moves (in the warning colour when it would land on another block).
 */

type IssueDrag = { kind: 'issue'; issueId: string };
export type PlanDrag = IssueDrag | BlockDrag;

/** Diagonal stripes of the page over a day nobody plans to work. */
const GREYED =
  'bg-[image:repeating-linear-gradient(135deg,rgb(var(--border)/0.45)_0_6px,transparent_6px_12px)]';

const sameSpan = (a: BlockSpan | null, b: BlockSpan | null) =>
  a?.start === b?.start && a?.end === b?.end;

export function PlanColumn({
  win,
  hours,
  mark,
  blocks,
  drag,
  now,
  hidden,
  onDrop,
  actions,
}: {
  /** The hours shown on this day, as instants. */
  win: BlockSpan;
  hours: HourWindow;
  mark: DayMark;
  blocks: readonly PlanBlock[];
  drag: PlanDrag | null;
  now: Date | null;
  /** Hidden on a phone, where one day shows at a time. */
  hidden: boolean;
  onDrop: (drag: PlanDrag, span: BlockSpan) => void;
  actions: BlockActions;
}) {
  const { t } = useT();
  const column = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<BlockSpan | null>(null);

  useEffect(() => {
    if (!drag) setPreview(null);
  }, [drag]);

  const spanAt = (clientY: number): BlockSpan | null => {
    const box = column.current?.getBoundingClientRect();
    if (!drag || !box) return null;
    const fraction = (clientY - box.top) / box.height;
    return drag.kind === 'issue'
      ? dropSpan(win, fraction)
      : movedSpan(win, fraction, drag.minutes, drag.heldMs);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!drag) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = drag.kind === 'issue' ? 'copy' : 'move';
    const next = spanAt(event.clientY);
    if (!sameSpan(next, preview)) setPreview(next);
  };

  const onDropHere = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const span = spanAt(event.clientY);
    setPreview(null);
    if (drag && span) onDrop(drag, span);
  };

  const movingId = drag?.kind === 'block' ? drag.blockId : undefined;
  const clashes = preview ? firstClash(blocks.map(spanOfBlock), preview, movingId) !== null : false;
  const previewAt = preview ? placeInWindow(preview, win) : null;
  const nowAt = now ? (now.getTime() - win.start) / (win.end - win.start) : null;
  const lines = Array.from({ length: Math.max(0, hours.end - hours.start - 1) }, (_, i) => i + 1);
  const length = hours.end - hours.start;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: where a drag lands; Plan and a block's Change time do it from the keyboard
    <div
      ref={column}
      data-plan-day
      onDragOver={onDragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPreview(null);
      }}
      onDrop={onDropHere}
      className={`relative h-full border-l border-line ${mark ? GREYED : ''} ${hidden ? 'hidden sm:block' : ''}`}
    >
      {lines.map((line) => (
        <div
          key={line}
          aria-hidden="true"
          className="absolute inset-x-0 border-t border-line/60"
          style={{ top: `${(line / length) * 100}%` }}
        />
      ))}
      {mark ? (
        <p className="absolute inset-x-1 top-1 rounded bg-surface/80 px-1 text-center text-[0.625rem] text-muted">
          {mark === 'dayOff' ? t('myPlan.dayOff') : t('myPlan.away')}
        </p>
      ) : null}
      {/* Over the blocks (z-10), the drop preview over both, all under the frosted top bar (z-15). */}
      {nowAt !== null && nowAt >= 0 && nowAt <= 1 ? (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 z-[11] border-t-2 border-rose-500"
          style={{ top: `${nowAt * 100}%` }}
        />
      ) : null}
      {blocks.map((block) => (
        <PlanBlockCard
          key={block.id}
          block={block}
          win={win}
          columnBox={() => column.current?.getBoundingClientRect() ?? null}
          actions={actions}
        />
      ))}
      {preview && previewAt ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-1 z-[12] rounded-lg border-2 border-dashed px-1.5 py-0.5 text-[0.625rem] tabular-nums ${clashes ? 'border-danger bg-danger/10 text-danger-soft' : 'border-accent bg-accent/10 text-content'}`}
          style={{ top: `${previewAt.top * 100}%`, height: `${previewAt.height * 100}%` }}
        >
          {formatClock(new Date(preview.start))}
        </div>
      ) : null}
    </div>
  );
}
