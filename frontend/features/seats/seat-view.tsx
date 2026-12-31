'use client';

import { BookOpenTextIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref, issueHref } from '../../lib/links.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { decisionHref } from '../decisions/decision-model.ts';
import { SeatBriefLink } from '../welcome-brief/seat-brief-link.tsx';
import { EditSeatForm } from './seat-form.tsx';
import { SeatHandovers } from './seat-handovers.tsx';
import { SeatLimitLine } from './seat-limit.tsx';
import { termDay, termRange } from './seat-model.ts';
import { ArchiveSeat, EndTerm, GiveSeat } from './seat-terms.tsx';
import { type SeatDetail, useSeat } from './use-seats.ts';

const BACK =
  'inline-flex min-h-6 items-center gap-1 rounded text-sm text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const CHIP =
  'shrink-0 rounded-full border border-line bg-raised px-2 py-0.5 text-[0.6875rem] font-medium text-muted';
const HEADING = 'text-sm font-semibold text-content';
const ITEM_LINK =
  'flex min-h-6 min-w-0 items-center gap-3 rounded text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * One seat (O1, O2, O3): what it is for and its duties, who holds it and
 * until when, its binder, everyone who held it (a past holder shown as a
 * former holder), its handovers, and what it owns that the reader may read. Admins and owners change it, give it to someone for a term,
 * end a term, or archive it.
 */
export function SeatView({ workspaceId, seatId }: { workspaceId: string; seatId: string }) {
  const { t } = useT();
  const detail = useSeat(workspaceId, seatId);
  usePageTitle(detail.data?.seat.name, t('nav.seats'));
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      <Link href={`/workspaces/${workspaceId}/seats`} className={BACK}>
        <span aria-hidden="true">←</span> {t('seat.all')}
      </Link>
      {detail.error instanceof ApiError && detail.error.status === 404 ? (
        <p className="mt-6 text-sm text-muted">{t('seat.gone')}</p>
      ) : detail.isError ? (
        <p role="alert" className="mt-6 text-sm text-danger-soft">
          {t('seat.loadFailed')}
        </p>
      ) : !detail.data ? (
        <div aria-hidden="true">
          <div className="mt-6 h-8 w-1/2 rounded-md bg-raised" />
          <div className="mt-8 h-32 rounded-xl border border-line/50 bg-raised/60" />
        </div>
      ) : (
        <Loaded workspaceId={workspaceId} detail={detail.data} />
      )}
    </div>
  );
}

function Loaded({ workspaceId, detail }: { workspaceId: string; detail: SeatDetail }) {
  const { t } = useT();
  const { seat, mayManage } = detail;
  const [editing, setEditing] = useState(false);
  const manages = mayManage && seat.archivedAt === null;
  return (
    <article className="mt-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="min-w-0 text-balance break-words text-xl font-semibold tracking-tight text-content sm:text-2xl">
          {seat.name}
        </h1>
        {seat.voting ? <span className={CHIP}>{t('seats.voting')}</span> : null}
        {seat.archivedAt ? <span className={CHIP}>{t('seats.archived')}</span> : null}
      </div>
      {editing ? (
        <EditSeatForm
          workspaceId={workspaceId}
          seatId={seat.id}
          saved={{
            name: seat.name,
            description: seat.description ?? '',
            duties: seat.duties ?? '',
            voting: seat.voting,
            termMonths: seat.termMonths,
            limitYears: seat.limitYears === null ? '' : String(seat.limitYears),
          }}
          onDone={() => setEditing(false)}
        />
      ) : (
        <>
          {seat.description ? (
            <p className="mt-3 max-w-[65ch] whitespace-pre-wrap text-pretty text-base leading-relaxed text-content">
              {seat.description}
            </p>
          ) : null}
          <Facts workspaceId={workspaceId} detail={detail} />
          {seat.archivedAt === null ? (
            <SeatBriefLink workspaceId={workspaceId} terms={detail.terms} />
          ) : null}
          {manages ? (
            <div className="mt-5 flex flex-wrap gap-2">
              <Button onClick={() => setEditing(true)}>{t('seat.edit')}</Button>
              <ArchiveSeat workspaceId={workspaceId} seatId={seat.id} />
            </div>
          ) : null}
          <section aria-labelledby="seat-duties" className="mt-7">
            <h2 id="seat-duties" className={HEADING}>
              {t('seat.duties')}
            </h2>
            <p className="mt-2 max-w-[65ch] whitespace-pre-wrap text-pretty text-sm leading-relaxed text-content">
              {seat.duties ?? <span className="text-muted">{t('seat.noDuties')}</span>}
            </p>
          </section>
        </>
      )}
      <Terms workspaceId={workspaceId} detail={detail} manages={manages} />
      <SeatHandovers workspaceId={workspaceId} detail={detail} manages={manages} />
      <Owns workspaceId={workspaceId} detail={detail} />
    </article>
  );
}

/** Who holds it and until when, its limit of years in a row, and its binder. */
function Facts({ workspaceId, detail }: { workspaceId: string; detail: SeatDetail }) {
  const { t, locale, plural } = useT();
  const { seat, binder } = detail;
  return (
    <dl className="mt-6 grid gap-x-6 gap-y-3 border-t border-line/60 pt-5 sm:grid-cols-2">
      <div>
        <dt className="text-xs text-faint">{t('seat.holder')}</dt>
        <dd className="mt-0.5 text-sm text-content">
          {seat.holder
            ? t('seat.holderUntil', {
                name: seat.holder.name ?? t('seat.formerMember'),
                date: termDay(seat.holder.endsOn, locale),
              })
            : t('seats.vacant')}
          {seat.holder ? (
            <SeatLimitLine term={seat.holder} limitYears={seat.limitYears} className="mt-0.5" />
          ) : null}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-faint">{t('seat.limit')}</dt>
        <dd className="mt-0.5 text-sm text-content">
          {seat.limitYears === null
            ? t('seat.limit.none')
            : plural('seat.limit.years', seat.limitYears)}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-faint">{t('seat.binder')}</dt>
        <dd className="mt-0.5 text-sm">
          {binder ? (
            <Link
              href={documentHref(workspaceId, binder.id)}
              className="inline-flex min-h-6 items-center gap-1.5 rounded text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              <BookOpenTextIcon size={16} aria-hidden="true" className="shrink-0 text-muted" />
              {binder.title}
            </Link>
          ) : (
            <span className="text-muted">{t('seat.binderGone')}</span>
          )}
        </dd>
      </div>
    </dl>
  );
}

/** Everyone who held the seat, will hold it, or holds it now; and for admins, giving it on. */
function Terms({
  workspaceId,
  detail,
  manages,
}: {
  workspaceId: string;
  detail: SeatDetail;
  manages: boolean;
}) {
  const { t, locale } = useT();
  const { seat, terms } = detail;
  return (
    <section aria-labelledby="seat-terms" className="mt-7">
      <h2 id="seat-terms" className={HEADING}>
        {t('seat.terms')}
      </h2>
      {terms.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('seat.noTerms')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line/50 rounded-xl border border-line/70 bg-raised shadow-card">
          {terms.map((term) => (
            <li
              key={term.id}
              data-seat-term={term.state}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5"
            >
              <span className="min-w-0 flex-1 text-sm text-content">
                {term.name ?? t('seat.formerMember')}
                <SeatLimitLine term={term} limitYears={seat.limitYears} className="mt-0.5" />
              </span>
              <span className="text-xs tabular-nums text-muted">{termRange(term, locale)}</span>
              <span className={CHIP}>{t(`seat.term.${term.state}`)}</span>
              {manages && term.state === 'current' ? (
                <EndTerm workspaceId={workspaceId} seatId={seat.id} term={term} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {manages ? <GiveSeat workspaceId={workspaceId} seat={seat} /> : null}
    </section>
  );
}

/** What the seat owns that the reader may read: issues, decisions and documents. */
function Owns({ workspaceId, detail }: { workspaceId: string; detail: SeatDetail }) {
  const { t } = useT();
  const { issues, decisions, documents } = detail.owns;
  const none = issues.length + decisions.length + documents.length === 0;
  return (
    <section aria-labelledby="seat-owns" className="mt-7">
      <h2 id="seat-owns" className={HEADING}>
        {t('seat.owns')}
      </h2>
      <p className="mt-1 max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
        {t('seat.ownsLead')}
      </p>
      {none ? <p className="mt-2 text-sm text-muted">{t('seat.owns.none')}</p> : null}
      {issues.length > 0 ? (
        <OwnedList heading={t('seat.owns.issues')}>
          {issues.map((issue) => (
            <li key={issue.id} className="flex items-center gap-3 py-1.5">
              <Link href={issueHref(workspaceId, issue.id)} className={`${ITEM_LINK} flex-1`}>
                <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                  {issue.key}
                </span>
                <span className="min-w-0 flex-1 truncate text-content">{issue.title}</span>
              </Link>
              <StatusBadge status={issue.status} />
            </li>
          ))}
        </OwnedList>
      ) : null}
      {decisions.length > 0 ? (
        <OwnedList heading={t('seat.owns.decisions')}>
          {decisions.map((decision) => (
            <li key={decision.id} className="py-1.5">
              <Link href={decisionHref(workspaceId, decision.id)} className={ITEM_LINK}>
                <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                  {decision.key}
                </span>
                <span className="min-w-0 flex-1 truncate text-content">{decision.title}</span>
              </Link>
            </li>
          ))}
        </OwnedList>
      ) : null}
      {documents.length > 0 ? (
        <OwnedList heading={t('seat.owns.documents')}>
          {documents.map((document) => (
            <li key={document.id} className="py-1.5">
              <Link href={documentHref(workspaceId, document.id)} className={ITEM_LINK}>
                <span className="min-w-0 flex-1 truncate text-content">{document.title}</span>
              </Link>
            </li>
          ))}
        </OwnedList>
      ) : null}
    </section>
  );
}

function OwnedList({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <h3 className="text-xs font-medium text-muted">{heading}</h3>
      <ul className="mt-1 divide-y divide-line/50">{children}</ul>
    </div>
  );
}
