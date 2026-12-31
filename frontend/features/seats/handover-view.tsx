'use client';

import { contracts } from '@robis/shared';
import Link from 'next/link';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { HandoverChecklist, HandoverLetter, HandoverRetro } from './handover-parts.tsx';
import { SeatLimitLine } from './seat-limit.tsx';
import { termDay } from './seat-model.ts';
import { type HandoverDetail, useHandoverChange, useSeatHandover } from './use-seat-handovers.ts';

const BACK =
  'inline-flex min-h-6 items-center gap-1 rounded text-sm text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const CHIP =
  'shrink-0 rounded-full border border-line bg-raised px-2 py-0.5 text-[0.6875rem] font-medium text-muted';

/**
 * One handover between a seat's holders (O3): who goes and who comes, the
 * days they work side by side, the checklist, the letter to the next
 * holder and the board's look back. Admins choose whether access goes at
 * the end, or cancel it; once it closes it reads as it was left.
 */
export function HandoverView({
  workspaceId,
  seatId,
  handoverId,
}: {
  workspaceId: string;
  seatId: string;
  handoverId: string;
}) {
  const { t } = useT();
  const detail = useSeatHandover(workspaceId, seatId, handoverId);
  const seatName = detail.data?.handover.seatName;
  usePageTitle(seatName ? t('seatHandover.title', { seat: seatName }) : undefined, t('nav.seats'));
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      <Link href={`/workspaces/${workspaceId}/seats/${seatId}`} className={BACK}>
        <span aria-hidden="true">←</span>{' '}
        {seatName ? t('seatHandover.back', { seat: seatName }) : t('seat.all')}
      </Link>
      {detail.error instanceof ApiError && detail.error.status === 404 ? (
        <p className="mt-6 text-sm text-muted">{t('seatHandover.gone')}</p>
      ) : detail.isError ? (
        <p role="alert" className="mt-6 text-sm text-danger-soft">
          {t('seatHandover.loadFailed')}
        </p>
      ) : !detail.data ? (
        <div aria-hidden="true">
          <div className="mt-6 h-8 w-1/2 rounded-md bg-raised" />
          <div className="mt-8 h-40 rounded-xl border border-line/50 bg-raised/60" />
        </div>
      ) : (
        <Loaded workspaceId={workspaceId} detail={detail.data} />
      )}
    </div>
  );
}

function Loaded({ workspaceId, detail }: { workspaceId: string; detail: HandoverDetail }) {
  const { t } = useT();
  const { handover } = detail;
  return (
    <article className="mt-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="min-w-0 text-balance break-words text-xl font-semibold tracking-tight text-content sm:text-2xl">
          {t('seatHandover.title', { seat: handover.seatName })}
        </h1>
        <span className={CHIP}>{t(`seatHandover.state.${handover.state}`)}</span>
      </div>
      <Facts detail={detail} />
      <Access workspaceId={workspaceId} detail={detail} />
      {handover.state !== 'open' ? (
        <p className="mt-4 text-sm text-muted">{t('seatHandover.closed')}</p>
      ) : null}
      <HandoverChecklist workspaceId={workspaceId} detail={detail} />
      <HandoverLetter workspaceId={workspaceId} detail={detail} />
      <HandoverRetro workspaceId={workspaceId} detail={detail} />
    </article>
  );
}

/** Who goes, who comes, the days they work side by side, and the seat's limit of years in a row. */
function Facts({ detail }: { detail: HandoverDetail }) {
  const { t, locale, plural } = useT();
  const { handover } = detail;
  const done = handover.state === 'completed';
  return (
    <dl className="mt-6 grid gap-x-6 gap-y-3 border-t border-line/60 pt-5 sm:grid-cols-3">
      <div>
        <dt className="text-xs text-faint">{t('seatHandover.outgoing')}</dt>
        <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-content">
          {handover.from.name ?? t('seat.formerMember')}
          {done ? <span className={CHIP}>{t('seatHandover.formerHolder')}</span> : null}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-faint">{t('seatHandover.incoming')}</dt>
        <dd className="mt-0.5 text-sm text-content">
          {handover.to ? (handover.to.name ?? t('seat.formerMember')) : t('seatHandover.nobody')}
          {handover.to && handover.state === 'open' ? (
            <SeatLimitLine term={handover.to} limitYears={handover.limitYears} className="mt-0.5" />
          ) : null}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-faint">{t('seatHandover.overlap')}</dt>
        <dd className="mt-0.5 text-sm tabular-nums text-content">
          {t('seat.termRange', {
            from: termDay(handover.opensOn, locale),
            to: termDay(handover.closesOn, locale),
          })}
        </dd>
      </div>
      {handover.limitYears !== null ? (
        <div>
          <dt className="text-xs text-faint">{t('seat.limit')}</dt>
          <dd className="mt-0.5 text-sm text-content">
            {plural('seat.limit.years', handover.limitYears)}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/** Whether the outgoing holder keeps access at the end, and for admins, changing that or cancelling. */
function Access({ workspaceId, detail }: { workspaceId: string; detail: HandoverDetail }) {
  const { t } = useT();
  const { handover, may } = detail;
  const params = { workspaceId, seatId: handover.seatId, handoverId: handover.id };
  const setAccess = useHandoverChange(workspaceId, handover.id, (removeAccess: boolean) =>
    call(contracts['seatHandovers.update'], { params, body: { removeAccess } }),
  );
  const cancel = useHandoverChange(workspaceId, handover.id, () =>
    call(contracts['seatHandovers.cancel'], { params }),
  );
  return (
    <div className="mt-5">
      <p className="text-sm text-content">
        {t(handover.removeAccess ? 'seatHandover.removeAccessOn' : 'seatHandover.removeAccessOff')}
      </p>
      {may.manage ? (
        <>
          <p className="mt-1 max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
            {t('seatHandover.removeAccess.note')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              disabled={setAccess.isPending}
              onClick={() => setAccess.mutate(!handover.removeAccess)}
            >
              {t(
                handover.removeAccess
                  ? 'seatHandover.removeAccess.turnOff'
                  : 'seatHandover.removeAccess.turnOn',
              )}
            </Button>
            <Button
              variant="danger"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate(undefined)}
            >
              {t('seatHandover.cancel')}
            </Button>
          </div>
          {setAccess.isError || cancel.isError ? (
            <div className="mt-2">
              <InlineError>{t('seatHandover.failed')}</InlineError>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
