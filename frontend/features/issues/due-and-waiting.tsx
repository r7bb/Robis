'use client';

import { contracts, SHIFT_WORK_DAYS_MAX, workDaysBetween } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { awayOnDueLine, backAfterDue, shortDay } from '../../lib/time-off.ts';
import { useWorkspaceDaysOff } from '../work-days/use-days-off.ts';
import { DueField } from './due-field.tsx';

type Dated = { id: string; key: string; title: string; dueOn: string };
type Offer = { workDays: number; issues: Dated[] };
type Outcome = { kind: 'moved'; count: number } | { kind: 'failed' } | null;

/** How many of the waiting issues are named in the offer before "and N more". */
const NAMED = 3;

/**
 * An issue's due day, and when it moves later, an offer to move what waits
 * on it by the same working days: the person sees which issues first, and
 * nothing moves unless they say so.
 */
export function DueAndWaiting({
  workspaceId,
  issueId,
  dueOn,
  finished,
  canEdit,
  onChange,
  assignee = null,
}: {
  workspaceId: string;
  issueId: string;
  dueOn: string | null;
  finished: boolean;
  canEdit: boolean;
  /** Saves the new day; rejects when it could not, which the page shows. */
  onChange: (dueOn: string | null) => Promise<unknown>;
  /** Who it is assigned to, with their days away; null for nobody. */
  assignee?: { name: string; timeOff?: readonly string[] } | null;
}) {
  const client = useQueryClient();
  const { t, plural, locale } = useT();
  const daysOff = useWorkspaceDaysOff(workspaceId);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);

  const change = async (next: string | null) => {
    const was = dueOn;
    setOffer(null);
    setOutcome(null);
    try {
      await onChange(next);
    } catch {
      // Not saved: the page says why, and there is nothing to move after it.
      return;
    }
    if (!was || !next) return;
    const workDays = workDaysBetween(was, next, new Set(daysOff));
    if (workDays < 1 || workDays > SHIFT_WORK_DAYS_MAX) return;
    try {
      const { issues } = await call(contracts['issues.waitingDue'], {
        params: { workspaceId, issueId },
      });
      if (issues.length) setOffer({ workDays, issues });
    } catch {
      // Only an offer: without the list, the day is still moved as asked.
    }
  };

  const move = async () => {
    if (!offer) return;
    setBusy(true);
    try {
      const { moved } = await call(contracts['issues.shiftWaitingDue'], {
        params: { workspaceId, issueId },
        body: {
          workDays: offer.workDays,
          issues: offer.issues.map(({ id, dueOn: day }) => ({ id, dueOn: day })),
        },
      });
      setOffer(null);
      setOutcome({ kind: 'moved', count: moved.length });
      void client.invalidateQueries({ queryKey: ['issue', workspaceId] });
      void client.invalidateQueries({ queryKey: ['issues'] });
    } catch {
      setOutcome({ kind: 'failed' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <DueField dueOn={dueOn} finished={finished} canEdit={canEdit} onChange={change} />
      {finished ? null : (
        <AwayOnDue
          line={awayOnDueLine(assignee, dueOn, locale)}
          back={canEdit ? backAfterDue(assignee, dueOn) : null}
          onMove={(day) => void change(day)}
        />
      )}
      <div aria-live="polite" className="empty:hidden">
        {offer ? (
          <WaitingOffer offer={offer} busy={busy} onMove={move} onLeave={() => setOffer(null)} />
        ) : outcome ? (
          <p className="text-xs text-muted">
            {outcome.kind === 'moved' && outcome.count > 0
              ? plural('issue.movedDays', outcome.count)
              : t(outcomeKey(outcome))}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * "Ana is away on the day it is due.", and, for whoever may change it, a
 * move to the first working day she is back; moving it then offers to move
 * what waits on it, as any later day does.
 */
function AwayOnDue({
  line,
  back,
  onMove,
}: {
  line: string | null;
  back: string | null;
  onMove: (day: string) => void;
}) {
  const { t, locale } = useT();
  if (!line) return null;
  return (
    <p className="text-xs text-muted">
      {line}
      {back ? (
        <>
          {' '}
          <button
            type="button"
            onClick={() => onMove(back)}
            className="rounded font-medium text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('issue.moveTo', { day: shortDay(back, locale) })}
          </button>
        </>
      ) : null}
    </p>
  );
}

function WaitingOffer({
  offer,
  busy,
  onMove,
  onLeave,
}: {
  offer: Offer;
  busy: boolean;
  onMove: () => void;
  onLeave: () => void;
}) {
  const { t, plural } = useT();
  const count = offer.issues.length;
  const named = offer.issues.slice(0, NAMED).map((issue) => issue.key);
  const more = count - named.length;
  const days = plural('issue.workingDays', offer.workDays);
  return (
    <div className="space-y-2 rounded-md border border-line bg-surface p-2.5 text-xs text-muted">
      <p>
        {plural('issue.waitOffer', count)}
        <span className="text-content">{named.join(', ')}</span>
        {more > 0 ? t('away.andMore', { count: more }) : ''}
        {plural('issue.waitAsk', count, { days })}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="primary" onClick={onMove} disabled={busy}>
          {busy ? t('away.moving') : plural('issue.moveThem', count)}
        </Button>
        <Button size="sm" onClick={onLeave} disabled={busy}>
          {plural('issue.leaveThem', count)}
        </Button>
      </div>
    </div>
  );
}

/** What came of a move that moved nothing: it failed, or there was nothing left to move. */
function outcomeKey(outcome: NonNullable<Outcome>): MessageKey {
  return outcome.kind === 'failed' ? 'issue.moveFailed' : 'issue.movedNone';
}
