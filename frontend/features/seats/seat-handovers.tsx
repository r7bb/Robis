'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { usePeople } from '../../lib/use-people.ts';
import { termDay } from './seat-model.ts';
import { PastLimit, refusedPastLimit } from './seat-terms.tsx';
import { handoverHref } from './use-seat-handovers.ts';
import { type SeatDetail, seatsKey } from './use-seats.ts';

const CHIP =
  'shrink-0 rounded-full border border-line bg-raised px-2 py-0.5 text-[0.6875rem] font-medium text-muted';
const OPEN_CHIP =
  'shrink-0 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[0.6875rem] font-medium text-content';
const FIELD =
  'h-10 w-full rounded-md border border-line bg-surface px-2.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-9 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';

/** Why opening failed, in words, by the API's code. */
function openFailure(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return 'seatHandover.open.failed';
  if (error.code === 'no_holder') return 'seatHandover.open.noHolder';
  if (error.code === 'handover_exists') return 'seatHandover.open.exists';
  if (error.code === 'next_term_set') return 'seatHandover.open.nextSet';
  return 'seatHandover.open.failed';
}

/**
 * A seat's handovers (O3): the open one first, then the rest, latest
 * first, each a link to its page; and for admins, opening one by hand from
 * today's holder while none is open.
 */
export function SeatHandovers({
  workspaceId,
  detail,
  manages,
}: {
  workspaceId: string;
  detail: SeatDetail;
  manages: boolean;
}) {
  const { t, locale } = useT();
  const { seat, handovers } = detail;
  const open = handovers.some((handover) => handover.state === 'open');
  return (
    <section aria-labelledby="seat-handovers" className="mt-7">
      <h2 id="seat-handovers" className="text-sm font-semibold text-content">
        {t('seatHandover.heading')}
      </h2>
      <p className="mt-1 max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
        {t('seatHandover.lead')}
      </p>
      {handovers.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('seatHandover.none')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line/50 rounded-xl border border-line/70 bg-raised shadow-card">
          {handovers.map((handover) => (
            <li key={handover.id}>
              <Link
                href={handoverHref(workspaceId, seat.id, handover.id)}
                className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-2.5 hover:bg-surface/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
              >
                <span className="min-w-0 flex-1 text-sm text-content">
                  {t('seatHandover.between', {
                    from: handover.fromName ?? t('seat.formerMember'),
                    to: handover.toName ?? t('seatHandover.nobody'),
                  })}
                </span>
                <span className="text-xs tabular-nums text-muted">
                  {t('seatHandover.closes', { date: termDay(handover.closesOn, locale) })}
                </span>
                <span className={handover.state === 'open' ? OPEN_CHIP : CHIP}>
                  {t(`seatHandover.state.${handover.state}`)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {manages && !open && seat.holder ? (
        <OpenHandover workspaceId={workspaceId} seatId={seat.id} limitYears={seat.limitYears} />
      ) : null}
    </section>
  );
}

/**
 * Open a handover by hand: who comes in (or whoever holds the next term),
 * and whether access goes at the end. An incoming term the API refuses for
 * the seat's limit says why, and can be opened anyway.
 */
function OpenHandover({
  workspaceId,
  seatId,
  limitYears,
}: {
  workspaceId: string;
  seatId: string;
  limitYears: number | null;
}) {
  const { t, plural } = useT();
  const id = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { list } = usePeople(workspaceId);
  const people = list.filter((member) => member.kind === 'human' && member.role !== 'GUEST');
  const [incoming, setIncoming] = useState('');
  const [removeAccess, setRemoveAccess] = useState(false);
  const open = useMutation({
    mutationFn: (pastLimit: boolean) =>
      call(contracts['seatHandovers.open'], {
        params: { workspaceId, seatId },
        body: {
          removeAccess,
          ...(incoming ? { incomingUserId: incoming } : {}),
          ...(pastLimit ? { pastLimit } : {}),
        },
      }),
    onSuccess: async (made) => {
      await queryClient.invalidateQueries({ queryKey: seatsKey(workspaceId) });
      router.push(handoverHref(workspaceId, seatId, made.handover.id));
    },
  });
  const pastLimit = open.isError && refusedPastLimit(open.error);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!open.isPending) open.mutate(false);
  };
  return (
    <form
      onSubmit={submit}
      aria-labelledby={`${id}-heading`}
      className="mt-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <h3 id={`${id}-heading`} className="text-sm font-medium text-content">
        {t('seatHandover.open')}
      </h3>
      <p className="mt-0.5 text-pretty text-xs leading-relaxed text-muted">
        {t('seatHandover.open.lead')}
      </p>
      <div className="mt-3 max-w-sm">
        <label htmlFor={`${id}-who`} className={LABEL}>
          {t('seatHandover.open.incoming')}
        </label>
        <select
          id={`${id}-who`}
          value={incoming}
          onChange={(event) => {
            open.reset();
            setIncoming(event.target.value);
          }}
          className={FIELD}
        >
          <option value="">{t('seatHandover.open.keepNext')}</option>
          {people.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </select>
      </div>
      <label className="mt-3 flex min-h-6 items-center gap-2 text-sm text-content">
        <input
          type="checkbox"
          checked={removeAccess}
          onChange={(event) => setRemoveAccess(event.target.checked)}
          className="size-4 accent-accent"
        />
        {t('seatHandover.open.removeAccess')}
      </label>
      <p className="mt-1 text-pretty text-xs leading-relaxed text-muted">
        {t('seatHandover.removeAccess.note')}
      </p>
      {pastLimit && limitYears !== null ? (
        <PastLimit
          message={plural('seatHandover.open.pastLimit', limitYears)}
          confirm={t('seatHandover.open.anyway')}
          pending={open.isPending}
          onConfirm={() => open.mutate(true)}
        />
      ) : open.isError ? (
        <div className="mt-2">
          <InlineError>{t(openFailure(open.error))}</InlineError>
        </div>
      ) : null}
      {pastLimit && limitYears !== null ? null : (
        <Button type="submit" variant="primary" className="mt-3" disabled={open.isPending}>
          {t('seatHandover.open.submit')}
        </Button>
      )}
    </form>
  );
}
