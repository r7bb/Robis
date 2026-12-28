'use client';

import { CHECKIN_OPEN_DAYS, can, mayAnswerCheckin, type Role, shiftDay } from '@robis/shared';
import Link from 'next/link';
import { formatClock } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { CheckinAnswerForm, dayWords } from './checkin-answer.tsx';
import { CheckinResults } from './checkin-results.tsx';
import { TurnOnCheckins } from './checkins-turn-on.tsx';
import { nextOpening } from './next-opening.ts';
import { useCheckinRound } from './use-checkins.ts';

/** The last day a round takes answers, on the workspace's clock: its fifth. */
function lastDay(opensOn: string): string {
  return shiftDay(opensOn, CHECKIN_OPEN_DAYS - 1);
}

const QUIET_LINK =
  'inline-flex min-h-11 items-center rounded-sm text-sm text-muted underline decoration-line underline-offset-4 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-0';

/**
 * The Check ins page: the round open now, to answer, and your own results
 * from the last one. Members only; a guest or anyone else is told so.
 * Until someone has done the rater practice here, a quiet link offers it;
 * after, a quieter one at the foot lets them go again.
 */
export function CheckinsView({ workspaceId, role }: { workspaceId: string; role: Role }) {
  const { t, locale } = useT();
  const round = useCheckinRound(workspaceId, mayAnswerCheckin(role));
  if (!mayAnswerCheckin(role)) {
    return <p className="text-sm text-muted">{t('checkins.notAllowed')}</p>;
  }
  const data = round.data;
  const practice = `/workspaces/${workspaceId}/checkins/practice`;
  return (
    <div>
      {round.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('checkins.loadFailed')}
        </p>
      ) : null}
      {data && !data.round ? (
        <NoRound
          workspaceId={workspaceId}
          on={data.on}
          nextOpensOn={data.nextOpensOn}
          nextOpensAt={data.nextOpensAt}
          mayTurnOn={can(role, 'checkin:configure')}
          practice={data.practised ? null : practice}
        />
      ) : null}
      {data?.round ? (
        <section aria-labelledby="checkin-round">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="checkin-round" className="text-sm font-semibold text-content">
              {t('checkins.open.title')}
            </h2>
            <p className="text-xs text-muted">
              {t('checkins.open.until', { day: dayWords(lastDay(data.round.opensOn), locale) })}
            </p>
          </div>
          {data.practised ? null : (
            <p className="-mt-2 mb-5 text-sm text-muted">
              <Link href={practice} className={QUIET_LINK}>
                {t('checkins.practice.first')}
              </Link>
            </p>
          )}
          <CheckinAnswerForm
            // A new round starts a new form, with its own kept draft.
            key={data.round.id}
            workspaceId={workspaceId}
            round={data.round}
            sent={data.answer}
            coversFrom={data.coversFrom ?? data.round.opensOn}
          />
        </section>
      ) : null}
      <CheckinResults workspaceId={workspaceId} />
      {data?.practised ? (
        <p className="mt-10">
          <Link href={practice} className={QUIET_LINK}>
            {t('checkins.practice.again')}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

/**
 * When the next round opens: later today, tomorrow or on a day, at the
 * time on the reader's clock (UI review 3, finding 4). Without the moment,
 * only the day, as before.
 */
function NextOpening({
  day,
  at,
  locale,
}: {
  day: string;
  at: string | Date | null;
  locale: string;
}) {
  const { t } = useT();
  if (!at) return <>{t('checkins.nextOn', { day: dayWords(day, locale) })}</>;
  const opensAt = new Date(at);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const next = nextOpening(opensAt, new Date(), zone);
  const time = formatClock(opensAt);
  if (next.when === 'today') return <>{t('checkins.nextToday', { time })}</>;
  if (next.when === 'tomorrow') return <>{t('checkins.nextTomorrow', { time })}</>;
  return <>{t('checkins.nextOnAt', { day: dayWords(next.day, locale), time })}</>;
}

/**
 * No round open: when the next opens, or that check ins are off, with a
 * button to turn them on for whoever may (an owner or admin).
 */
function NoRound({
  workspaceId,
  on,
  nextOpensOn,
  nextOpensAt,
  mayTurnOn,
  practice,
}: {
  workspaceId: string;
  on: boolean;
  nextOpensOn: string | null;
  /** The moment it opens, said on the reader's own clock. */
  nextOpensAt: string | Date | null;
  mayTurnOn: boolean;
  /** Where to practise, while the person has not yet. */
  practice: string | null;
}) {
  const { t, locale } = useT();
  if (!on) {
    return (
      <div className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
        <p className="text-sm text-content">
          {t(mayTurnOn ? 'checkins.offForAdmin' : 'checkins.off')}
        </p>
        {mayTurnOn ? <TurnOnCheckins workspaceId={workspaceId} /> : null}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
      <p className="text-sm text-content">{t('checkins.noRound')}</p>
      {nextOpensOn ? (
        <p className="mt-1 text-sm text-muted">
          <NextOpening day={nextOpensOn} at={nextOpensAt} locale={locale} />
        </p>
      ) : null}
      {practice ? (
        <p className="mt-3 text-sm text-muted">
          {t('checkins.practice.offer')}{' '}
          <Link href={practice} className={QUIET_LINK}>
            {t('checkins.practice.first')}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
