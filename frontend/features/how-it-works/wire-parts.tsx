'use client';

import { PlugsConnectedIcon, PlugsIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';
import { queueDots, waitingLabel } from './wire-model.ts';

/**
 * The pieces "Cut the wire" is drawn with: a pane for each person, and the
 * switch between them with the two ends of the wire.
 */

export function WirePane({
  who,
  note,
  tint,
  pending,
  online,
  flash,
  children,
}: {
  who: string;
  /** A word after the name, such as "simulated". */
  note?: string;
  tint: Tint;
  pending: number;
  online: boolean;
  flash: boolean;
  children: ReactNode;
}) {
  const colour = TINT_CLASSES[tint];
  return (
    <div
      data-pane=""
      data-flash={flash}
      className="rounded-[1.5rem] border border-line bg-raised p-[clamp(1rem,2vw,1.5rem)]"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`grid size-8 place-items-center rounded-full text-xs font-semibold ${colour.block} ${colour.ink}`}
          >
            {who.slice(0, 2).toUpperCase()}
          </span>
          <span className="text-base font-semibold text-content">{who}</span>
          {note ? (
            <span className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">
              {note}
            </span>
          ) : null}
        </span>
        <span className="text-sm tabular-nums text-muted">
          {online ? 'Up to date' : waitingLabel(pending)}
        </span>
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-surface p-4 transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-within:border-accent">
        <p className="mb-2 flex items-center gap-2 font-mono text-xs text-faint">
          <span>ROB-128</span>
          <span aria-hidden="true">/</span>
          <span>To do</span>
        </p>
        {children}
      </div>

      <Outbox count={pending} tint={tint} />
    </div>
  );
}

/** The queue under a pane: a dot per change waiting to cross. */
function Outbox({ count, tint }: { count: number; tint: Tint }) {
  const { dots, more } = queueDots(count);
  return (
    <div className="mt-4 flex min-h-6 items-center gap-3" aria-hidden="true">
      <span className="text-xs text-faint">Outbox</span>
      <span className="flex flex-wrap items-center gap-1">
        {Array.from({ length: dots }, (_, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the dots are identical and only their count matters.
            key={index}
            data-queue-dot=""
            className={`size-2.5 rounded-full ${TINT_CLASSES[tint].block} ring-1 ring-content/30`}
          />
        ))}
        {more ? <span className="text-xs text-muted">and more</span> : null}
        {dots === 0 ? <span className="text-xs text-faint">empty</span> : null}
      </span>
    </div>
  );
}

/**
 * The switch, between the two ends of the wire. A spark runs along an end
 * each time a change crosses it: rightwards for yours, leftwards for Mia's.
 */
export function WireSwitch({
  online,
  onToggle,
  sparks,
}: {
  online: boolean;
  onToggle: () => void;
  sparks: { right: number; left: number };
}) {
  return (
    <div className="flex flex-col items-center lg:flex-row">
      <span data-wire-seg="before">
        <span key={`r${sparks.right}`} data-spark={sparks.right > 0 ? 'right' : undefined} />
        <span key={`l${sparks.left}`} data-spark={sparks.left > 0 ? 'left' : undefined} />
      </span>

      <div className="flex flex-col items-center gap-2 px-3 py-2">
        <button
          type="button"
          role="switch"
          aria-checked={online}
          aria-label="Network between the two copies"
          onClick={onToggle}
          className={`relative h-10 w-[4.5rem] rounded-full border p-1 transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-surface ${
            online ? 'border-transparent bg-accent' : 'border-line bg-raised'
          }`}
        >
          <span
            data-switch-knob=""
            className={`grid size-8 place-items-center rounded-full shadow-sm ${
              online ? 'bg-accent-contrast text-accent' : 'bg-content text-surface'
            }`}
          >
            {online ? (
              <PlugsConnectedIcon aria-hidden="true" className="size-4" weight="bold" />
            ) : (
              <PlugsIcon aria-hidden="true" className="size-4" weight="bold" />
            )}
          </span>
        </button>
        <span className="text-xs font-medium text-muted" aria-hidden="true">
          {online ? 'Network on' : 'Network off'}
        </span>
      </div>

      <span data-wire-seg="after">
        <span key={`r${sparks.right}`} data-spark={sparks.right > 0 ? 'right' : undefined} />
        <span key={`l${sparks.left}`} data-spark={sparks.left > 0 ? 'left' : undefined} />
      </span>
    </div>
  );
}
