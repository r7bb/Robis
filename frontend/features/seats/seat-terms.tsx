'use client';

import { contracts, seatToday } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { usePeople } from '../../lib/use-people.ts';
import { type SeatDetail, seatsKey } from './use-seats.ts';

const FIELD =
  'h-10 w-full rounded-md border border-line bg-surface px-2.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-9 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';

/** What went wrong, in words, by the API's code. */
function failure(error: unknown, fallback: MessageKey): MessageKey {
  if (!(error instanceof ApiError)) return fallback;
  if (error.code === 'overlap') return 'seat.give.overlap';
  if (error.code === 'held') return 'seat.archive.held';
  return fallback;
}

/** Whether the API refused a term for carrying someone past the seat's limit. */
export function refusedPastLimit(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'past_term_limit';
}

/** After a change of term or seat, everything about seats reads again. */
function useSeatChange<T, V = void>(workspaceId: string, write: (asked: V) => Promise<T>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: seatsKey(workspaceId) }),
  });
}

/**
 * Give the seat to a member for a term: from a day (today unless changed)
 * to a day (a usual term on, unless one is chosen). A term running then
 * ends the day before; what the seat owns goes to them as it stands. One
 * the API refuses for the seat's limit says why, and can be added anyway:
 * Robis records the limit, the body's own rules say whether to make an
 * exception.
 */
export function GiveSeat({ workspaceId, seat }: { workspaceId: string; seat: SeatDetail['seat'] }) {
  const { t, plural } = useT();
  const id = useId();
  const { list } = usePeople(workspaceId);
  const people = list.filter((member) => member.kind === 'human' && member.role !== 'GUEST');
  const [userId, setUserId] = useState('');
  const [startsOn, setStartsOn] = useState(seatToday());
  const [endsOn, setEndsOn] = useState('');
  const give = useSeatChange(workspaceId, (pastLimit: boolean) =>
    call(contracts['seats.startTerm'], {
      params: { workspaceId, seatId: seat.id },
      body: {
        userId,
        startsOn,
        ...(endsOn ? { endsOn } : {}),
        ...(pastLimit ? { pastLimit } : {}),
      },
    }),
  );
  const pastLimit = give.isError && refusedPastLimit(give.error);
  // A changed field asks again, so a confirmation never carries over to other days or people.
  const edit = (set: (value: string) => void) => (value: string) => {
    give.reset();
    set(value);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (userId && !give.isPending) give.mutate(false);
  };
  return (
    <form
      onSubmit={submit}
      aria-labelledby={`${id}-heading`}
      className="mt-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <h3 id={`${id}-heading`} className="text-sm font-medium text-content">
        {t('seat.give')}
      </h3>
      <p className="mt-0.5 text-pretty text-xs leading-relaxed text-muted">
        {plural('seat.give.lead', seat.termMonths)}
      </p>
      <div className="mt-3 grid gap-3 [@media(min-width:420px)]:grid-cols-3">
        <div>
          <label htmlFor={`${id}-who`} className={LABEL}>
            {t('seat.give.who')}
          </label>
          <select
            id={`${id}-who`}
            required
            value={userId}
            onChange={(event) => edit(setUserId)(event.target.value)}
            className={FIELD}
          >
            <option value="">{t('seat.give.pick')}</option>
            {people.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-from`} className={LABEL}>
            {t('seat.give.from')}
          </label>
          <input
            id={`${id}-from`}
            type="date"
            required
            value={startsOn}
            onChange={(event) => edit(setStartsOn)(event.target.value)}
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor={`${id}-to`} className={LABEL}>
            {t('seat.give.to')}
          </label>
          <input
            id={`${id}-to`}
            type="date"
            min={startsOn}
            value={endsOn}
            onChange={(event) => edit(setEndsOn)(event.target.value)}
            className={FIELD}
          />
        </div>
      </div>
      {pastLimit && seat.limitYears !== null ? (
        <PastLimit
          message={plural('seat.give.pastLimit', seat.limitYears)}
          confirm={t('seat.give.anyway')}
          pending={give.isPending}
          onConfirm={() => give.mutate(true)}
        />
      ) : give.isError ? (
        <div className="mt-2">
          <InlineError>{t(failure(give.error, 'seat.give.failed'))}</InlineError>
        </div>
      ) : null}
      {pastLimit && seat.limitYears !== null ? null : (
        <Button
          type="submit"
          variant="primary"
          className="mt-3"
          disabled={!userId || give.isPending}
        >
          {t('seat.give.submit')}
        </Button>
      )}
    </form>
  );
}

/**
 * Why a term was refused for the seat's limit, and a button to record it
 * anyway; the warning is announced when it appears.
 */
export function PastLimit({
  message,
  confirm,
  pending,
  onConfirm,
}: {
  message: string;
  confirm: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <div role="alert" className="mt-3 rounded-lg border border-amber-400/35 bg-amber-400/10 p-3">
      <p className="max-w-[65ch] text-pretty text-sm leading-relaxed text-amber-300">{message}</p>
      <Button className="mt-2" disabled={pending} onClick={onConfirm}>
        {confirm}
      </Button>
    </div>
  );
}

/** End the current term today: the seat has no holder from tomorrow. */
export function EndTerm({
  workspaceId,
  seatId,
  term,
}: {
  workspaceId: string;
  seatId: string;
  term: SeatDetail['terms'][number];
}) {
  const { t } = useT();
  const end = useSeatChange(workspaceId, () =>
    call(contracts['seats.endTerm'], {
      params: { workspaceId, seatId, termId: term.id },
      body: {},
    }),
  );
  // Ending today changes nothing for a term that ends today already.
  if (term.endsOn === seatToday()) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="ghost" disabled={end.isPending} onClick={() => end.mutate()}>
        {t('seat.end')}
      </Button>
      {end.isError ? <InlineError>{t('seat.end.failed')}</InlineError> : null}
    </span>
  );
}

/** Archive a seat nobody holds now or later; refused, with why, while it is held. */
export function ArchiveSeat({ workspaceId, seatId }: { workspaceId: string; seatId: string }) {
  const { t } = useT();
  const archive = useSeatChange(workspaceId, () =>
    call(contracts['seats.archive'], { params: { workspaceId, seatId } }),
  );
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button variant="danger" disabled={archive.isPending} onClick={() => archive.mutate()}>
        {t('seat.archive')}
      </Button>
      {archive.isError ? (
        <InlineError>{t(failure(archive.error, 'seat.archive.failed'))}</InlineError>
      ) : null}
    </span>
  );
}
