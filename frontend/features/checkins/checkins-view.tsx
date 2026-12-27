'use client';

import { CHECKIN_OPEN_DAYS, can, mayAnswerCheckin, type Role, shiftDay } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { CheckinAnswerForm, dayWords } from './checkin-answer.tsx';
import { CheckinResults } from './checkin-results.tsx';
import { TurnOnCheckins } from './checkins-turn-on.tsx';
import { useCheckinRound } from './use-checkins.ts';

/** The last day a round takes answers, on the workspace's clock: its fifth. */
function lastDay(opensOn: string): string {
  return shiftDay(opensOn, CHECKIN_OPEN_DAYS - 1);
}

/**
 * The Check ins page: the round open now, to answer, and your own results
 * from the last one. Members only; a guest or anyone else is told so.
 */
export function CheckinsView({ workspaceId, role }: { workspaceId: string; role: Role }) {
  const { t, locale } = useT();
  const round = useCheckinRound(workspaceId, mayAnswerCheckin(role));
  if (!mayAnswerCheckin(role)) {
    return <p className="text-sm text-muted">{t('checkins.notAllowed')}</p>;
  }
  const data = round.data;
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
          mayTurnOn={can(role, 'checkin:configure')}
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
    </div>
  );
}

/**
 * No round open: when the next opens, or that check ins are off, with a
 * button to turn them on for whoever may (an owner or admin).
 */
function NoRound({
  workspaceId,
  on,
  nextOpensOn,
  mayTurnOn,
}: {
  workspaceId: string;
  on: boolean;
  nextOpensOn: string | null;
  mayTurnOn: boolean;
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
          {t('checkins.nextOn', { day: dayWords(nextOpensOn, locale) })}
        </p>
      ) : null}
    </div>
  );
}
