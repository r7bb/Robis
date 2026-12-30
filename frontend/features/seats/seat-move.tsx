'use client';

import { ArrowDownIcon, ArrowUpIcon } from '@phosphor-icons/react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

const MOVE =
  'inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent';

/**
 * Up and down for one seat in the Seats table, for admins and owners. At
 * an end the button stays where it is, marked unavailable rather than
 * taken out of reach, so the keyboard's place is kept as the rows move.
 */
export function SeatMoveButtons({
  seatName,
  first,
  last,
  pending,
  onMove,
}: {
  seatName: string;
  first: boolean;
  last: boolean;
  pending: boolean;
  onMove: (direction: 'up' | 'down') => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <MoveButton
        label="seats.moveUp"
        seatName={seatName}
        unavailable={first || pending}
        onClick={() => onMove('up')}
        direction="up"
      />
      <MoveButton
        label="seats.moveDown"
        seatName={seatName}
        unavailable={last || pending}
        onClick={() => onMove('down')}
        direction="down"
      />
    </div>
  );
}

function MoveButton({
  label,
  seatName,
  unavailable,
  onClick,
  direction,
}: {
  label: MessageKey;
  seatName: string;
  unavailable: boolean;
  onClick: () => void;
  direction: 'up' | 'down';
}) {
  const { t } = useT();
  const Icon = direction === 'up' ? ArrowUpIcon : ArrowDownIcon;
  return (
    <button
      type="button"
      aria-label={t(label, { seat: seatName })}
      aria-disabled={unavailable || undefined}
      data-seat-move={direction}
      className={MOVE}
      onClick={() => {
        if (!unavailable) onClick();
      }}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}
