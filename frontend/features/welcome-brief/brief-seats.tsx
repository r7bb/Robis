'use client';

import { BookOpenTextIcon } from '@phosphor-icons/react';
import { seatPath, type WelcomeBrief } from '@robis/shared';
import Link from 'next/link';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref, issueHref, personHref } from '../../lib/links.ts';
import { decisionHref } from '../decisions/decision-model.ts';
import { delegationHref } from '../delegations/delegation-model.ts';
import { Part } from '../joining/catch-up-view.tsx';
import { termDay } from '../seats/seat-model.ts';
import { BRIEF_LINK, BRIEF_ROW, BRIEF_ROWS, KEY, NONE } from './brief-styles.ts';

/**
 * The welcome brief's seat parts (X2): for a seat holder, their seat with
 * its term, its binder first, the open work it owns that they may read,
 * and the authority delegated to it; for everyone, who holds which seat today.
 */

type MySeat = WelcomeBrief['mySeats'][number];

function SeatWork({ seat, workspaceId }: { seat: MySeat; workspaceId: string }) {
  const { t } = useT();
  const { issues, decisions, documents } = seat.owns;
  if (issues.length + decisions.length + documents.length === 0) {
    return <p className={`mt-1 ${NONE}`}>{t('brief.seatWorkNone')}</p>;
  }
  return (
    <ul className={`mt-1 ${BRIEF_ROWS}`}>
      {issues.map((issue) => (
        <li key={issue.id} className={BRIEF_ROW}>
          <Link href={issueHref(workspaceId, issue.id)} className={`${BRIEF_LINK} min-w-0 flex-1`}>
            <span className={KEY}>{issue.key}</span>
            <span className="min-w-0 truncate">{issue.title}</span>
          </Link>
          <StatusBadge status={issue.status} />
        </li>
      ))}
      {decisions.map((decision) => (
        <li key={decision.id} className={BRIEF_ROW}>
          <Link href={decisionHref(workspaceId, decision.id)} className={`${BRIEF_LINK} min-w-0`}>
            <span className={KEY}>{decision.key}</span>
            <span className="min-w-0 truncate">{decision.title}</span>
          </Link>
        </li>
      ))}
      {documents.map((document) => (
        <li key={document.id} className={BRIEF_ROW}>
          <Link href={documentHref(workspaceId, document.id)} className={`${BRIEF_LINK} min-w-0`}>
            <span className="min-w-0 truncate">{document.title}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Authority delegated to the seat and in force today; nothing at all when there is none. */
function SeatDelegations({ seat, workspaceId }: { seat: MySeat; workspaceId: string }) {
  const { t } = useT();
  if (seat.delegations.length === 0) return null;
  return (
    <>
      <h3 className="mt-4 text-xs font-medium text-muted">{t('brief.seatDelegations')}</h3>
      <ul className={`mt-1 ${BRIEF_ROWS}`}>
        {seat.delegations.map((delegation) => (
          <li key={delegation.id} className={`${BRIEF_ROW} flex-wrap`}>
            <Link
              href={delegationHref(workspaceId, delegation.id)}
              className={`${BRIEF_LINK} min-w-0`}
            >
              <span className="min-w-0 break-words">{delegation.what}</span>
            </Link>
            {delegation.limit ? (
              <span className="min-w-0 break-words text-muted">{delegation.limit}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

/** One seat the reader holds, or is about to. */
export function YourSeat({ seat, workspaceId }: { seat: MySeat; workspaceId: string }) {
  const { t, locale } = useT();
  const days = { from: termDay(seat.startsOn, locale), to: termDay(seat.endsOn, locale) };
  return (
    <Part id={`brief-seat-${seat.id}`} title={t('brief.yourSeat', { seat: seat.name })}>
      <p className="text-sm text-muted">
        {seat.state === 'upcoming' ? t('brief.term.upcoming', days) : t('brief.term.current', days)}{' '}
        <Link href={seatPath(workspaceId, seat.id)} className={BRIEF_LINK}>
          {t('brief.seatPage')}
        </Link>
      </p>
      <h3 className="mt-4 text-xs font-medium text-muted">{t('brief.binder')}</h3>
      {seat.binder ? (
        <p className="mt-1 text-sm text-muted">
          <Link href={documentHref(workspaceId, seat.binder.id)} className={BRIEF_LINK}>
            <BookOpenTextIcon size={16} aria-hidden="true" className="shrink-0 text-muted" />
            {seat.binder.title}
          </Link>{' '}
          {t('brief.binderLead')}
        </p>
      ) : (
        <p className={`mt-1 ${NONE}`}>{t('brief.binderNone')}</p>
      )}
      <h3 className="mt-4 text-xs font-medium text-muted">{t('brief.seatWork')}</h3>
      <SeatWork seat={seat} workspaceId={workspaceId} />
      <SeatDelegations seat={seat} workspaceId={workspaceId} />
    </Part>
  );
}

/** Who holds which seat today; only where the workspace has seats. */
export function WhoIsWho({ brief, workspaceId }: { brief: WelcomeBrief; workspaceId: string }) {
  const { t } = useT();
  if (brief.seats.length === 0) return null;
  return (
    <Part id="brief-seats" title={t('brief.seats')}>
      <ul className={BRIEF_ROWS}>
        {brief.seats.map((seat) => (
          <li key={seat.id} className={`${BRIEF_ROW} justify-between`}>
            <Link href={seatPath(workspaceId, seat.id)} className={`${BRIEF_LINK} min-w-0`}>
              <span className="min-w-0 truncate">{seat.name}</span>
            </Link>
            {seat.holderId ? (
              <Link href={personHref(workspaceId, seat.holderId)} className={BRIEF_LINK}>
                {seat.holderName ?? t('seat.formerMember')}
              </Link>
            ) : (
              <span className="text-sm text-muted">{t('brief.vacant')}</span>
            )}
          </li>
        ))}
      </ul>
    </Part>
  );
}
