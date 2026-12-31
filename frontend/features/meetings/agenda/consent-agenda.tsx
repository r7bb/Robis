'use client';

import type { ReactNode } from 'react';
import { useId } from 'react';
import { InlineError } from '../../../components/ui/primitives.tsx';
import { ApiError } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { STATE_LABEL } from '../motions/motion-model.ts';
import { type AgendaAnswer, type AgendaItem, useMoveConsent, usePullItem } from './use-agenda.ts';

const BUTTON =
  'inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';
const PRIMARY = `${BUTTON} bg-accent text-accent-contrast hover:bg-accent-hover`;
const QUIET = `${BUTTON} text-muted hover:bg-content/5 hover:text-content`;

type Consent = AgendaAnswer['consent'];

/** What a failed write says: the server's own words where it gave them, else the fallback. */
function failure(error: Error | null, fallback: string): string | null {
  if (error instanceof ApiError) return error.message;
  return error ? fallback : null;
}

/**
 * The consent agenda, grouped before the other items: how many are on
 * it, what that means, its items (`children`), and the motion that adopts
 * them, moved from here or standing with its state.
 */
export function ConsentGroup({
  workspaceId,
  meetingId,
  consent,
  count,
  onShowMotions,
  children,
}: {
  workspaceId: string;
  meetingId: string;
  consent: Consent;
  /** The items still on it. */
  count: number;
  /** Opens the meeting's Motions, where the motion is seconded and voted on. */
  onShowMotions?: (() => void) | undefined;
  children: ReactNode;
}) {
  const { t, plural } = useT();
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-2 rounded-md border border-line/60 bg-content/[0.02] p-2.5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h4 id={headingId} className="text-xs font-medium text-content">
          {t('meetingAgenda.consent.heading')}
        </h4>
        <span className="text-[0.6875rem] tabular-nums text-muted">
          {plural('meetingAgenda.consent.count', count)}
        </span>
      </div>
      <p className="text-xs text-faint">{t('meetingAgenda.consent.lead')}</p>
      {children}
      <ConsentMotion
        workspaceId={workspaceId}
        meetingId={meetingId}
        consent={consent}
        count={count}
        onShowMotions={onShowMotions}
      />
    </section>
  );
}

/**
 * The motion that adopts the consent agenda: Move the consent agenda for a
 * voting seat's holder while none stands and items are on it; once moved,
 * that it was, with its state and the way to Motions.
 */
function ConsentMotion({
  workspaceId,
  meetingId,
  consent,
  count,
  onShowMotions,
}: {
  workspaceId: string;
  meetingId: string;
  consent: Consent;
  count: number;
  onShowMotions?: (() => void) | undefined;
}) {
  const { t } = useT();
  const move = useMoveConsent(workspaceId, meetingId);
  if (consent.motionState) {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span>{t('meetingAgenda.consent.moved')}</span>
        <span className="rounded-full bg-content/5 px-1.5 py-0.5 font-medium text-content">
          {t(STATE_LABEL[consent.motionState])}
        </span>
        {onShowMotions ? (
          <button type="button" onClick={onShowMotions} className={QUIET}>
            {t('meetingAgenda.consent.openMotions')}
          </button>
        ) : null}
      </div>
    );
  }
  if (!consent.mayMove || count === 0) return null;
  const error = failure(move.error, t('meetingAgenda.consent.failed'));
  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={move.isPending}
        onClick={() => move.mutate(undefined, { onSuccess: () => onShowMotions?.() })}
        className={PRIMARY}
      >
        {t(move.isPending ? 'meetingAgenda.consent.moving' : 'meetingAgenda.consent.move')}
      </button>
      {error ? <InlineError>{error}</InlineError> : null}
    </div>
  );
}

/**
 * Beside a consent item: Ask to discuss, for whoever may while no motion
 * stands; or, once taken out, who took it out.
 */
export function ConsentMark({
  workspaceId,
  meetingId,
  item,
  mayPull,
}: {
  workspaceId: string;
  meetingId: string;
  item: AgendaItem;
  mayPull: boolean;
}) {
  const { t } = useT();
  const pull = usePullItem(workspaceId, meetingId);
  if (item.pulled) {
    return (
      <p className="mt-1 text-xs text-muted">
        {item.pulled.by
          ? t('meetingAgenda.consent.pulledBy', { name: item.pulled.by.name })
          : t('meetingAgenda.consent.pulled')}
      </p>
    );
  }
  if (!item.consent || !mayPull) return null;
  const error = failure(pull.error, t('meetingAgenda.consent.failed'));
  return (
    <div className="mt-1 space-y-1">
      <button
        type="button"
        disabled={pull.isPending}
        aria-label={t('meetingAgenda.consent.pullLabel', { title: item.title ?? '' })}
        onClick={() => pull.mutate(item.id)}
        className={`-ml-2 ${QUIET}`}
      >
        {t('meetingAgenda.consent.pull')}
      </button>
      {error ? <InlineError>{error}</InlineError> : null}
    </div>
  );
}
