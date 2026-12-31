'use client';

import { IdentificationBadgeIcon } from '@phosphor-icons/react';
import { seatPath } from '@robis/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';
import { NewSeatForm } from './seat-form.tsx';
import { SeatLimitLine } from './seat-limit.tsx';
import { sortSeats, termDay } from './seat-model.ts';
import { SeatMoveButtons } from './seat-move.tsx';
import { type SeatSummary, useMoveSeat, useSeats } from './use-seats.ts';

/**
 * The Seats page (O1): every role the group fills, who holds it today and
 * when their term ends, in a table that reads row by row; archived seats
 * under it, quieter. Admins and owners add seats here; each opens to its
 * own page.
 */
export function SeatsView({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const seats = useSeats(workspaceId);
  const [adding, setAdding] = useState(false);

  if (seats.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('seats.listFailed')}
      </p>
    );
  }
  if (seats.isPending) return <LoadingRows />;

  const { mayManage } = seats.data;
  const list = sortSeats(seats.data.seats, locale);
  const inUse = list.filter((seat) => seat.archivedAt === null);
  const archived = list.filter((seat) => seat.archivedAt !== null);

  return (
    <div className="space-y-6">
      {mayManage ? (
        adding ? (
          <NewSeatForm workspaceId={workspaceId} onDone={() => setAdding(false)} />
        ) : (
          <Button variant="primary" onClick={() => setAdding(true)}>
            {t('seats.new')}
          </Button>
        )
      ) : null}
      {inUse.length === 0 ? (
        <NoSeats mayManage={mayManage} />
      ) : (
        <SeatTable workspaceId={workspaceId} seats={inUse} mayManage={mayManage} />
      )}
      {archived.length > 0 ? (
        <section aria-labelledby="seats-archived">
          <h2 id="seats-archived" className="text-sm font-semibold text-content">
            {t('seats.archivedHeading')}
          </h2>
          <ul className="mt-2 space-y-1">
            {archived.map((seat) => (
              <li key={seat.id}>
                <Link
                  href={seatPath(workspaceId, seat.id)}
                  className="inline-flex min-h-6 items-center rounded text-sm text-muted hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  {seat.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/**
 * Seat, holder, term end, binder: one row each, the seat's name opening its
 * page. Admins and owners also move a seat up or down the list.
 */
function SeatTable({
  workspaceId,
  seats,
  mayManage,
}: {
  workspaceId: string;
  seats: readonly SeatSummary[];
  mayManage: boolean;
}) {
  const { t, locale } = useT();
  const move = useMoveSeat(workspaceId);
  // The seat last moved, so its new place is read out once the list has it.
  const [movedId, setMovedId] = useState<string | null>(null);
  const movedAt = seats.findIndex((seat) => seat.id === movedId);
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border border-line/70 bg-raised shadow-card">
        <table className="w-full sm:min-w-[34rem] text-left text-sm">
          <caption className="sr-only">{t('nav.seats')}</caption>
          <thead>
            <tr className="border-b border-line/60 text-xs text-muted">
              <th scope="col" className="px-3 py-2.5 sm:px-4 font-medium">
                {t('seats.col.seat')}
              </th>
              <th scope="col" className="px-3 py-2.5 sm:px-4 font-medium">
                {t('seats.col.holder')}
              </th>
              <th scope="col" className="hidden px-3 py-2.5 sm:px-4 font-medium sm:table-cell">
                {t('seats.col.termEnd')}
              </th>
              <th scope="col" className="px-3 py-2.5 sm:px-4 font-medium">
                {t('seats.col.binder')}
              </th>
              {mayManage ? (
                <th scope="col" className="px-3 py-2.5 sm:px-4 font-medium">
                  {t('seats.col.order')}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/50">
            {seats.map((seat, index) => (
              <tr key={seat.id} data-seat-row={seat.id}>
                <th scope="row" className="px-3 py-2.5 sm:px-4 font-medium">
                  <Link
                    href={seatPath(workspaceId, seat.id)}
                    className="inline-flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 rounded text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                  >
                    {seat.name}
                    {seat.voting ? (
                      <span className="rounded-full border border-line px-1.5 text-[0.6875rem] font-normal text-muted">
                        {t('seats.voting')}
                      </span>
                    ) : null}
                  </Link>
                </th>
                <td className="px-3 py-2.5 sm:px-4 text-content">
                  {seat.holder ? (
                    (seat.holder.name ?? t('seat.formerMember'))
                  ) : (
                    <span className="text-muted">{t('seats.vacant')}</span>
                  )}
                  {seat.holder ? (
                    <span className="block text-xs tabular-nums text-muted sm:hidden">
                      {t('seats.col.termEnd')} {termDay(seat.holder.endsOn, locale)}
                    </span>
                  ) : null}
                  {seat.holder ? (
                    <SeatLimitLine
                      term={seat.holder}
                      limitYears={seat.limitYears}
                      className="mt-0.5 max-w-[24ch]"
                    />
                  ) : null}
                </td>
                <td className="hidden px-3 py-2.5 sm:px-4 tabular-nums text-muted sm:table-cell">
                  {seat.holder ? termDay(seat.holder.endsOn, locale) : null}
                </td>
                <td className="px-3 py-2.5 sm:px-4">
                  {seat.binderDocumentId ? (
                    <Link
                      href={documentHref(workspaceId, seat.binderDocumentId)}
                      aria-label={t('seats.binderOpenNamed', { seat: seat.name })}
                      className="inline-flex min-h-6 items-center rounded text-muted hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                    >
                      {t('seats.binderOpen')}
                    </Link>
                  ) : null}
                </td>
                {mayManage ? (
                  <td className="px-3 py-1.5 sm:px-4">
                    <SeatMoveButtons
                      seatName={seat.name}
                      first={index === 0}
                      last={index === seats.length - 1}
                      pending={move.isPending}
                      onMove={(direction) =>
                        move.mutate(
                          { seatId: seat.id, direction },
                          { onSuccess: () => setMovedId(seat.id) },
                        )
                      }
                    />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {move.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('seats.moveFailed')}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {movedAt === -1
          ? ''
          : t('seats.movedTo', {
              seat: seats[movedAt]!.name,
              place: movedAt + 1,
              count: seats.length,
            })}
      </p>
    </div>
  );
}

function LoadingRows() {
  return (
    <div aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <div key={n} className="h-11 rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </div>
  );
}

/** Where seats come from, said to whoever may add them, and to everyone else. */
function NoSeats({ mayManage }: { mayManage: boolean }) {
  const { t } = useT();
  return (
    <div
      data-empty="seats"
      className="rounded-xl border border-line/60 bg-raised px-5 py-6 text-center shadow-card sm:px-8 sm:py-9"
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-3 grid size-10 place-items-center rounded-lg border border-accent/25 bg-accent/10 text-accent-soft sm:mb-4"
      >
        <IdentificationBadgeIcon size={20} weight="duotone" />
      </span>
      <p className="text-balance text-sm font-semibold text-content">{t('seats.none')}</p>
      <p className="mx-auto mt-1.5 max-w-[46ch] text-pretty text-sm leading-relaxed text-muted">
        {t(mayManage ? 'seats.noneLead' : 'seats.noneLeadReader')}
      </p>
    </div>
  );
}
