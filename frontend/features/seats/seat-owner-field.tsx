'use client';

import { type SeatOwnedKind, seatPath } from '@robis/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useSeatsOffered } from '../organization/use-organization.ts';
import { type OwnerSeat, seatOwnerLabel, seatsToGive } from './seat-model.ts';
import { useSeats, useSetSeatOwner } from './use-seats.ts';

/**
 * The seat that owns an issue or a decision, beside who it is assigned to:
 * "Seat: Treasurer (Dana)", the seat's holder today (O1). Whoever may
 * change the item picks a seat or none; anyone else reads it, linked to
 * the seat's page. Draws nothing where the workspace has no seats and the
 * item has none, or where organization mode is off (O8), so a workspace
 * that does not use them never sees them.
 */
export function SeatOwnerField({
  workspaceId,
  kind,
  itemId,
  owner,
  canEdit,
  className,
  wrap = (field) => field,
}: {
  workspaceId: string;
  kind: SeatOwnedKind;
  itemId: string;
  owner: (OwnerSeat & { id: string }) | null;
  canEdit: boolean;
  /** The look of a value where it sits (the issue's rail, a decision's facts). */
  className: string;
  /** Its frame where it sits, such as a named fact; drawn only when the field is. */
  wrap?: (field: ReactNode) => ReactNode;
}) {
  const { t, locale } = useT();
  const offered = useSeatsOffered(workspaceId);
  const seats = useSeats(workspaceId, offered && canEdit);
  const change = useSetSeatOwner(workspaceId, kind, itemId);
  if (!offered) return null;
  const choices = seatsToGive(seats.data?.seats ?? [], locale);
  if (!owner && choices.length === 0) return null;
  const label = owner ? seatOwnerLabel(owner, locale) : null;

  if (!canEdit) {
    if (!owner || !label) return null;
    return wrap(
      <Link
        href={seatPath(workspaceId, owner.id)}
        className="flex min-h-8 items-center rounded-md px-2 text-sm text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('seatOwner.option', { label })}
      </Link>,
    );
  }

  const listed = owner && !choices.some((seat) => seat.id === owner.id);
  return wrap(
    <div>
      <select
        aria-label={t('seatOwner.label')}
        value={owner?.id ?? ''}
        disabled={change.isPending}
        onChange={(event) => change.mutate(event.target.value || null)}
        className={className}
      >
        <option value="">{t('seatOwner.none')}</option>
        {/* An archived seat that still owns it stays a choice, so the list shows what is set. */}
        {listed && label ? (
          <option value={owner.id}>{t('seatOwner.option', { label })}</option>
        ) : null}
        {choices.map((seat) => (
          <option key={seat.id} value={seat.id}>
            {t('seatOwner.option', {
              label: seatOwnerLabel(
                {
                  name: seat.name,
                  archived: false,
                  holderId: seat.holder?.userId ?? null,
                  holderName: seat.holder?.name ?? null,
                },
                locale,
              ),
            })}
          </option>
        ))}
      </select>
      {change.isError ? (
        <p role="alert" className="px-2 text-xs text-danger-soft">
          {t('seatOwner.failed')}
        </p>
      ) : null}
    </div>,
  );
}
